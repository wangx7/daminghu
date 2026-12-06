#!/usr/bin/env python3
"""Apply KHR_mesh_quantization (Uint16 POSITION + Int8 NORMAL) to a binary GLB in-place."""

import json
import struct
import sys
import numpy as np


GLB_MAGIC = 0x46546C67
CHUNK_JSON = 0x4E4F534A
CHUNK_BIN = 0x004E4942

COMP_BYTE = 5120
COMP_UBYTE = 5121
COMP_SHORT = 5122
COMP_USHORT = 5123
COMP_UINT = 5125
COMP_FLOAT = 5126

TYPE_COUNTS = {
    "SCALAR": 1,
    "VEC2": 2,
    "VEC3": 3,
    "VEC4": 4,
    "MAT2": 4,
    "MAT3": 9,
    "MAT4": 16,
}

COMP_DTYPES = {
    COMP_BYTE: np.dtype("<i1"),
    COMP_UBYTE: np.dtype("<u1"),
    COMP_SHORT: np.dtype("<i2"),
    COMP_USHORT: np.dtype("<u2"),
    COMP_UINT: np.dtype("<u4"),
    COMP_FLOAT: np.dtype("<f4"),
}


def read_accessor_array(gltf: dict, bin_data: bytes, acc_idx: int) -> np.ndarray:
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    count = int(acc["count"])
    ncomp = TYPE_COUNTS[acc["type"]]
    dtype = COMP_DTYPES[acc["componentType"]]
    elem_bytes = dtype.itemsize * ncomp
    stride = int(bv.get("byteStride") or elem_bytes)
    start = int(bv.get("byteOffset", 0)) + int(acc.get("byteOffset", 0))

    if stride == elem_bytes:
        arr = np.frombuffer(bin_data, dtype=dtype, count=count * ncomp, offset=start)
        return arr.reshape((count, ncomp)).copy()

    out = np.empty((count, ncomp), dtype=dtype)
    for i in range(count):
        off = start + i * stride
        out[i] = np.frombuffer(bin_data, dtype=dtype, count=ncomp, offset=off)
    return out


def pad4(buf: bytes, pad_byte: bytes = b"\x00") -> bytes:
    rem = len(buf) % 4
    if rem:
        return buf + pad_byte * (4 - rem)
    return buf


def quantize_glb(path: str) -> None:
    with open(path, "rb") as f:
        raw = f.read()

    magic, version, total_len = struct.unpack_from("<III", raw, 0)
    if magic != GLB_MAGIC or version != 2:
        raise ValueError(f"Invalid GLB header in {path}")

    off = 12
    json_bytes = None
    bin_bytes = b""
    while off < total_len:
        clen, ctype = struct.unpack_from("<II", raw, off)
        cdata = raw[off + 8 : off + 8 + clen]
        if ctype == CHUNK_JSON:
            json_bytes = cdata
        elif ctype == CHUNK_BIN:
            bin_bytes = cdata
        off += 8 + clen

    if json_bytes is None:
        raise ValueError(f"Missing JSON chunk in {path}")

    gltf = json.loads(json_bytes.decode("utf-8"))
    nodes = gltf.get("nodes", [])
    meshes = gltf.get("meshes", [])
    accessors = gltf.get("accessors", [])
    buffer_views = gltf.get("bufferViews", [])

    # Map mesh index -> referencing node indices
    mesh_to_nodes: dict[int, list[int]] = {}
    for ni, node in enumerate(nodes):
        if "mesh" in node:
            mesh_to_nodes.setdefault(node["mesh"], []).append(ni)

    extra_chunks: list[bytes] = []

    def append_view(data: bytes, byte_stride: int, target: int = 34962) -> int:
        new_idx = len(buffer_views)
        padded = pad4(data, b"\x00")
        extra_chunks.append(padded)
        buffer_views.append(
            {
                "buffer": 0,
                "byteOffset": -1,  # filled during rebuild
                "byteLength": len(data),
                "byteStride": byte_stride,
                "target": target,
                "_extra_chunk_idx": len(extra_chunks) - 1,
            }
        )
        return new_idx

    quantized_any = False

    for mi, mesh in enumerate(meshes):
        ref_nodes = mesh_to_nodes.get(mi, [])
        if len(ref_nodes) != 1:
            continue
        node = nodes[ref_nodes[0]]
        if "rotation" in node:
            continue
        if "matrix" in node:
            m = [float(v) for v in node["matrix"]]
            ident3 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]
            if len(m) != 16 or any(abs(m[i] - ident3[i]) > 1e-6 for i in range(12)) or abs(m[15] - 1.0) > 1e-6:
                continue
            old_t = [m[12], m[13], m[14]]
        else:
            scale = node.get("scale", [1, 1, 1])
            if any(abs(float(s) - 1.0) > 1e-6 for s in scale):
                continue
            old_t = [float(v) for v in node.get("translation", [0.0, 0.0, 0.0])]

        prims = mesh.get("primitives", [])
        if len(prims) != 1:
            continue
        prim = prims[0]
        attrs = prim.get("attributes", {})
        pos_idx = attrs.get("POSITION")
        if pos_idx is None:
            continue
        pos_acc = accessors[pos_idx]
        if (
            pos_acc.get("componentType") != COMP_FLOAT
            or pos_acc.get("type") != "VEC3"
            or int(pos_acc.get("count", 0)) < 100
        ):
            continue

        # Quantize POSITION -> UNSIGNED_SHORT normalized (stride 8)
        pos = read_accessor_array(gltf, bin_bytes, pos_idx).astype(np.float64)
        pmin = pos.min(axis=0)
        pmax = pos.max(axis=0)
        span = float(max((pmax - pmin).max(), 1e-6))

        q = np.clip(np.rint(((pos - pmin) / span) * 65535.0), 0, 65535).astype("<u2")
        q4 = np.zeros((q.shape[0], 4), dtype="<u2")
        q4[:, :3] = q

        pos_bv_idx = append_view(q4.tobytes(), byte_stride=8, target=34962)
        pos_acc["bufferView"] = pos_bv_idx
        pos_acc["byteOffset"] = 0
        pos_acc["componentType"] = COMP_USHORT
        pos_acc["normalized"] = True
        pos_acc["min"] = [int(x) for x in q.min(axis=0)]
        pos_acc["max"] = [int(x) for x in q.max(axis=0)]

        node.pop("matrix", None)
        node["translation"] = [
            old_t[0] + float(pmin[0]),
            old_t[1] + float(pmin[1]),
            old_t[2] + float(pmin[2]),
        ]
        node["scale"] = [span, span, span]
        quantized_any = True

        # Quantize NORMAL -> BYTE normalized (stride 4)
        nor_idx = attrs.get("NORMAL")
        if nor_idx is not None:
            nor_acc = accessors[nor_idx]
            if nor_acc.get("componentType") == COMP_FLOAT and nor_acc.get("type") == "VEC3":
                nor = read_accessor_array(gltf, bin_bytes, nor_idx).astype(np.float64)
                qn = np.clip(np.rint(nor * 127.0), -127, 127).astype("<i1")
                qn4 = np.zeros((qn.shape[0], 4), dtype="<i1")
                qn4[:, :3] = qn

                nor_bv_idx = append_view(qn4.tobytes(), byte_stride=4, target=34962)
                nor_acc["bufferView"] = nor_bv_idx
                nor_acc["byteOffset"] = 0
                nor_acc["componentType"] = COMP_BYTE
                nor_acc["normalized"] = True
                nor_acc.pop("min", None)
                nor_acc.pop("max", None)

    if not quantized_any:
        return

    # Collect referenced bufferViews and rebuild compact BIN buffer
    used_bv: set[int] = set()
    for acc in accessors:
        if "bufferView" in acc:
            used_bv.add(acc["bufferView"])
    for img in gltf.get("images", []):
        if "bufferView" in img:
            used_bv.add(img["bufferView"])

    new_bin_parts: list[bytes] = []
    new_offset = 0
    bv_remap: dict[int, int] = {}
    new_buffer_views: list[dict] = []

    for old_idx in sorted(used_bv):
        bv = dict(buffer_views[old_idx])
        if "_extra_chunk_idx" in bv:
            chunk_idx = bv.pop("_extra_chunk_idx")
            slice_bytes = extra_chunks[chunk_idx][: bv["byteLength"]]
        else:
            start = int(bv.get("byteOffset", 0))
            length = int(bv["byteLength"])
            slice_bytes = bin_bytes[start : start + length]

        padded = pad4(slice_bytes, b"\x00")
        bv["byteOffset"] = new_offset
        new_bin_parts.append(padded)
        new_offset += len(padded)

        bv_remap[old_idx] = len(new_buffer_views)
        new_buffer_views.append(bv)

    for acc in accessors:
        if "bufferView" in acc:
            acc["bufferView"] = bv_remap[acc["bufferView"]]
    for img in gltf.get("images", []):
        if "bufferView" in img:
            img["bufferView"] = bv_remap[img["bufferView"]]

    gltf["bufferViews"] = new_buffer_views
    final_bin = b"".join(new_bin_parts)
    if gltf.get("buffers"):
        gltf["buffers"][0]["byteLength"] = len(final_bin)

    for key in ("extensionsUsed", "extensionsRequired"):
        ext_list = list(gltf.get(key, []))
        if "KHR_mesh_quantization" not in ext_list:
            ext_list.append("KHR_mesh_quantization")
        gltf[key] = ext_list

    json_out = pad4(json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8"), b" ")
    bin_out = pad4(final_bin, b"\x00")
    total_out = 12 + 8 + len(json_out) + (8 + len(bin_out) if len(bin_out) > 0 else 0)

    with open(path, "wb") as f:
        f.write(struct.pack("<III", GLB_MAGIC, 2, total_out))
        f.write(struct.pack("<II", len(json_out), CHUNK_JSON))
        f.write(json_out)
        if len(bin_out) > 0:
            f.write(struct.pack("<II", len(bin_out), CHUNK_BIN))
            f.write(bin_out)


if __name__ == "__main__":
    for p in sys.argv[1:]:
        quantize_glb(p)
