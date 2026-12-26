<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  AVATAR_PRESETS,
  MAX_NICKNAME_LENGTH,
  MAX_PROFILE_BIO_LENGTH,
  MAX_PROFILE_TITLE_LENGTH,
  PLAYER_TITLE_PRESETS,
  pickRandomNickname,
  sanitizeNickname,
  sanitizeProfileBio,
  sanitizeProfileTitle,
  type AvatarPresetId,
} from '@daminghu/shared';
import { useGameStore } from '../stores/gameStore';
import HudIcon from './HudIcon.vue';
import PlayerAvatar from './PlayerAvatar.vue';

const store = useGameStore();

const nicknameDraft = ref(store.playerNickname);
const titleDraft = ref(store.playerTitle);
const bioDraft = ref(store.playerBio);
const fileInputRef = ref<HTMLInputElement | null>(null);
const uploadError = ref('');
const uploading = ref(false);

watch(
  () => store.playerNickname,
  (val) => {
    nicknameDraft.value = val;
  },
);

watch(
  () => store.playerTitle,
  (val) => {
    titleDraft.value = val;
  },
);

watch(
  () => store.playerBio,
  (val) => {
    bioDraft.value = val;
  },
);

const previewNickname = computed(() => sanitizeNickname(nicknameDraft.value) || store.playerNickname);
const previewTitle = computed(() => sanitizeProfileTitle(titleDraft.value));
const previewBio = computed(() => sanitizeProfileBio(bioDraft.value));

const hasUnsavedText = computed(
  () =>
    sanitizeNickname(nicknameDraft.value) !== store.playerNickname ||
    sanitizeProfileTitle(titleDraft.value) !== store.playerTitle ||
    sanitizeProfileBio(bioDraft.value) !== store.playerBio,
);

function saveProfileText() {
  const cleanNick = sanitizeNickname(nicknameDraft.value);
  if (!cleanNick) {
    store.showNotice('昵称不能为空', '请输入 1~12 个字的江湖名号。');
    nicknameDraft.value = store.playerNickname;
    return;
  }
  store.updatePlayerProfile({
    nickname: cleanNick,
    title: titleDraft.value,
    bio: bioDraft.value,
  });
  nicknameDraft.value = store.playerNickname;
  titleDraft.value = store.playerTitle;
  bioDraft.value = store.playerBio;
  store.showNotice('名帖已更新', `江湖名号「${store.playerNickname}」已保存并同步！`);
}

function rollRandomNickname() {
  nicknameDraft.value = pickRandomNickname(nicknameDraft.value);
}

function applyPresetTitle(title: string) {
  titleDraft.value = title;
  store.updatePlayerProfile({ title });
}

function selectAvatarPreset(id: AvatarPresetId) {
  uploadError.value = '';
  store.updatePlayerProfile({
    avatarPreset: id,
    customAvatarDataUrl: null,
  });
}

function triggerAvatarUpload() {
  uploadError.value = '';
  fileInputRef.value?.click();
}

function removeCustomAvatar() {
  uploadError.value = '';
  store.resetCustomAvatar();
  store.showNotice('头像已恢复', '已切回当前选中的国风印章头像。');
}

function cropImageToAvatarDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败，请重试。'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('无法解析该图片格式，请选择 JPG / PNG / WebP 图片。'));
      img.onload = () => {
        const nw = img.naturalWidth || img.width;
        const nh = img.naturalHeight || img.height;
        if (!nw || !nh || nw > 4096 || nh > 4096) {
          reject(new Error('图片分辨率过高（请不超过 4096×4096），请压缩后重试。'));
          return;
        }
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('浏览器不支持画布裁剪。'));
          return;
        }
        const side = Math.min(nw, nh);
        const sx = Math.max(0, Math.floor((nw - side) / 2));
        const sy = Math.max(0, Math.floor((nh - side) / 2));
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.86);
        if (dataUrl.length > 135_000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.68);
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

async function onAvatarFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  const ALLOWED_AVATAR_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
  if (!ALLOWED_AVATAR_MIMES.has(file.type)) {
    uploadError.value = '仅支持 JPG / PNG / WebP / GIF 图片格式。';
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    uploadError.value = '单张图片请勿超过 10MB。';
    return;
  }
  uploading.value = true;
  uploadError.value = '';
  try {
    const dataUrl = await cropImageToAvatarDataUrl(file);
    const { changed, persisted } = store.updatePlayerProfile({ customAvatarDataUrl: dataUrl });
    if (!changed) {
      uploadError.value = '头像图片体积过大或格式不受支持，请换一张图片重试。';
    } else if (!persisted) {
      store.showNotice('头像已临时生效', '当前浏览器存储空间不足或已禁用本地存档，刷新后需重新上传。');
    } else {
      store.showNotice('头像已更换', '已自动居中裁剪并保存自定义头像！');
    }
  } catch (err) {
    uploadError.value = err instanceof Error ? err.message : '头像处理失败，请更换图片重试。';
  } finally {
    uploading.value = false;
  }
}
</script>

<template>
  <div class="profile-panel">
    <!-- 顶部名帖实时预览卡片 -->
    <div class="profile-preview-card">
      <div class="profile-preview-left">
        <PlayerAvatar
          :nickname="previewNickname"
          :preset="store.playerAvatarPreset"
          :custom-data-url="store.playerCustomAvatar"
          size="xl"
        />
        <div class="profile-preview-meta">
          <div class="profile-preview-name-row">
            <strong>{{ previewNickname }}</strong>
            <span v-if="previewTitle" class="hok-tag gold">{{ previewTitle }}</span>
            <span v-else class="hok-tag cyan">大明湖游览客</span>
          </div>
          <p class="profile-preview-bio">
            {{ previewBio || '四面荷花三面柳，一城山色半城湖。' }}
          </p>
          <div class="profile-preview-stats">
            <span class="skin-pill">印章 {{ store.hud.visitedIds.length }}/{{ store.hud.totalLandmarks }}</span>
            <span class="skin-pill">华服 {{ store.unlockedSkins.length }}/4</span>
            <span class="skin-pill">状元题 {{ store.totalQuizSolved }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- 基本资料：昵称 / 称号 / 签名 -->
    <div class="section-label" style="margin-top: 14px">
      <HudIcon name="user" size="xs" />
      <span>个人名帖信息（自动本地保存并实时同步至联机与聊天）</span>
    </div>

    <div class="profile-form-card">
      <div class="profile-field">
        <div class="profile-field-head">
          <label for="profile-nickname-input">江湖昵称</label>
          <span class="coord-line">{{ nicknameDraft.trim().length }}/{{ MAX_NICKNAME_LENGTH }}</span>
        </div>
        <div class="profile-nick-row">
          <input
            id="profile-nickname-input"
            v-model="nicknameDraft"
            class="mp-input"
            type="text"
            :maxlength="MAX_NICKNAME_LENGTH"
            placeholder="输入昵称（如：明湖剑仙）"
            @keydown.enter="(e) => { if (!e.isComposing) saveProfileText(); }"
          />
          <button type="button" class="guofeng-btn" @click="rollRandomNickname">
            <HudIcon name="sparkle" size="sm" />
            <span>随机雅号</span>
          </button>
          <button
            type="button"
            class="primary-btn profile-save-btn"
            :disabled="!hasUnsavedText"
            @click="saveProfileText"
          >
            <HudIcon name="check" size="sm" />
            <span>{{ hasUnsavedText ? '保存修改' : '已保存' }}</span>
          </button>
        </div>
      </div>

      <div class="profile-field">
        <div class="profile-field-head">
          <label for="profile-title-input">专属称号（可选）</label>
          <span class="coord-line">{{ titleDraft.trim().length }}/{{ MAX_PROFILE_TITLE_LENGTH }}</span>
        </div>
        <div class="profile-title-input-row">
          <input
            id="profile-title-input"
            v-model="titleDraft"
            class="mp-input"
            type="text"
            :maxlength="MAX_PROFILE_TITLE_LENGTH"
            placeholder="自定义或点选下方称号（展示于个人名帖卡片）"
            @keydown.enter="(e) => { if (!e.isComposing) saveProfileText(); }"
          />
          <button
            v-if="titleDraft"
            type="button"
            class="unequip-btn"
            @click="applyPresetTitle('')"
          >
            清除
          </button>
        </div>
        <div class="profile-chip-row">
          <button
            v-for="preset in PLAYER_TITLE_PRESETS"
            :key="preset"
            type="button"
            class="profile-chip"
            :class="{ active: titleDraft === preset }"
            @click="applyPresetTitle(preset)"
          >
            {{ preset }}
          </button>
        </div>
      </div>

      <div class="profile-field">
        <div class="profile-field-head">
          <label for="profile-bio-input">游湖寄语（可选）</label>
          <span class="coord-line">{{ bioDraft.trim().length }}/{{ MAX_PROFILE_BIO_LENGTH }}</span>
        </div>
        <input
          id="profile-bio-input"
          v-model="bioDraft"
          class="mp-input"
          type="text"
          :maxlength="MAX_PROFILE_BIO_LENGTH"
          placeholder="四面荷花三面柳，一城山色半城湖"
          @keydown.enter="saveProfileText"
          @blur="hasUnsavedText && saveProfileText()"
        />
      </div>
    </div>

    <!-- 头像设置：自定义上传 + 8 款国风预设头像 -->
    <div class="section-label" style="margin-top: 16px">
      <HudIcon name="emblem" size="xs" />
      <span>头像印章定制（支持国风纹章或上传本地图片）</span>
    </div>

    <div class="profile-avatar-actions">
      <input
        ref="fileInputRef"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        class="sr-only-input"
        @change="onAvatarFileChange"
      />
      <button type="button" class="guofeng-btn active" :disabled="uploading" @click="triggerAvatarUpload">
        <HudIcon name="upload" size="sm" />
        <span>{{ uploading ? '裁剪保存中…' : '上传自定义头像' }}</span>
      </button>
      <button
        v-if="store.playerCustomAvatar"
        type="button"
        class="unequip-btn"
        @click="removeCustomAvatar"
      >
        移除自定义图片
      </button>
      <span class="coord-line">自动居中裁剪为圆形印章，仅保存在本机浏览器</span>
    </div>

    <p v-if="uploadError" class="profile-error">{{ uploadError }}</p>

    <div class="profile-avatar-grid">
      <button
        v-for="item in AVATAR_PRESETS"
        :key="item.id"
        type="button"
        class="profile-avatar-option"
        :class="{ active: !store.playerCustomAvatar && store.playerAvatarPreset === item.id }"
        @click="selectAvatarPreset(item.id)"
      >
        <PlayerAvatar
          :nickname="previewNickname"
          :preset="item.id"
          size="lg"
        />
        <div class="profile-avatar-label">
          <strong>{{ item.name }}</strong>
          <span>{{ item.subtitle }}</span>
        </div>
        <span
          v-if="!store.playerCustomAvatar && store.playerAvatarPreset === item.id"
          class="profile-avatar-check"
          aria-label="当前使用"
        >
          <HudIcon name="check" size="xs" />
        </span>
      </button>
    </div>
  </div>
</template>
