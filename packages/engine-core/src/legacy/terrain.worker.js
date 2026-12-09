import { ChunkWorld } from './world.js';

self.onmessage = ({ data: season }) => {
  const terrain = ChunkWorld.generateTerrain(season);
  const transfer = Object.values(terrain.grid).map(array => array.buffer);
  for (const tile of terrain.tiles) {
    transfer.push(tile.position.buffer, tile.normal.buffer, tile.color.buffer, tile.index.buffer);
  }
  self.postMessage(terrain, transfer);
};
