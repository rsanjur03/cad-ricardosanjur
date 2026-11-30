<template>
  <dialog
    ref="dialogEl"
    class="native-cad-dialog native-cad-dialog-lg"
    aria-labelledby="projects-dialog-title"
    closedby="any"
    @close="onNativeClose"
    @pointerdown="onPointerDown"
    @pointerup="onPointerUp"
  >
    <div class="modal-head">
      <h1 id="projects-dialog-title" class="dialog-h1">☁️ Proyectos y Nube VPS Contabo</h1>
      <button type="button" class="ts-close" aria-label="Cerrar proyectos" @click="requestClose">✕</button>
    </div>

    <div class="modal-body">
      <div class="filter-pills">
        <button
          type="button"
          class="fpill"
          :class="{ active: tab === 'local' }"
          @click="tab = 'local'"
        >
          💾 Proyectos Locales ({{ localProjects.length }})
        </button>
        <button
          type="button"
          class="fpill"
          :class="{ active: tab === 'cloud' }"
          @click="tab = 'cloud'"
        >
          ☁️ Nube VPS Contabo {{ cloudCfg.token ? '· Conectado' : '' }}
        </button>
      </div>

      <!-- TAB LOCAL -->
      <template v-if="tab === 'local'">
        <div class="proj-save-bar">
          <input
            v-model="saveName"
            type="text"
            class="ts-input"
            placeholder="Nombre del proyecto (ej. Finca_Boquete_2026)"
            autofocus
          />
          <button type="button" class="tbtn tbtn-primary" @click="handleSaveLocal">
            💾 Guardar Local
          </button>
        </div>

        <div class="ts-toolbar">
          <button type="button" class="tbtn" @click="$emit('export-json', saveName)">
            ⬇️ Exportar .cadpro.json
          </button>
          <button type="button" class="tbtn" @click="triggerJsonImport">
            ⬆️ Importar .cadpro.json
          </button>
          <input
            ref="jsonFileInput"
            type="file"
            accept=".json,.cadpro.json"
            class="hidden-input"
            @change="onJsonFileSelected"
          />
        </div>

        <div v-if="localProjects.length === 0" class="ts-empty">
          <p>No tienes proyectos guardados localmente en este navegador todavía.</p>
          <p class="ts-empty-sub">
            Guarda aquí tus levantamientos (puntos COGO, grupos, polígono ANATI, TIN, alineamiento y volúmenes) para retomarlos al instante.
          </p>
        </div>

        <div v-else class="proj-list">
          <div v-for="proj in localProjects" :key="proj.id" class="proj-card">
            <div class="proj-info">
              <div class="proj-name">{{ proj.name }}</div>
              <div class="proj-meta mono">
                {{ proj.pointCount }} pts · UTM {{ proj.utmZone }}N · {{ formatDate(proj.updatedAt) }}
              </div>
            </div>
            <div class="proj-actions">
              <button type="button" class="tbtn tbtn-primary tbtn-xs" @click="loadRecord(proj)">
                Abrir
              </button>
              <button
                type="button"
                class="gact gact-danger"
                title="Eliminar proyecto local"
                @click="$emit('delete-local', proj.id)"
              >
                🗑️
              </button>
            </div>
          </div>
        </div>
      </template>

      <!-- TAB NUBE VPS CONTABO -->
      <template v-else>
        <div class="cat-box">
          <div class="cat-box-head">
            <span class="cat-box-title">Servidor API · VPS Contabo</span>
            <span class="cat-pill" :class="{ 'cat-pill-ok': Boolean(cloudCfg.token) }">
              {{ cloudCfg.token ? cloudCfg.email : 'Sin sesión' }}
            </span>
          </div>

          <div class="field-group">
            <label for="vps-url">URL del Backend (vps-api)</label>
            <input
              id="vps-url"
              v-model="cloudCfg.apiBaseUrl"
              type="url"
              class="ts-input"
              placeholder="https://api.ricardosanjur.com"
            />
          </div>

          <template v-if="!cloudCfg.token">
            <div class="field-grid-2">
              <div class="field-group">
                <label for="vps-email">Correo</label>
                <input
                  id="vps-email"
                  v-model="cloudCfg.email"
                  type="email"
                  class="ts-input"
                  placeholder="topografo@ricardosanjur.com"
                />
              </div>
              <div class="field-group">
                <label for="vps-pass">Contraseña</label>
                <input
                  id="vps-pass"
                  v-model="password"
                  type="password"
                  class="ts-input"
                  placeholder="••••••••"
                />
              </div>
            </div>
            <div class="ts-toolbar">
              <button
                type="button"
                class="tbtn tbtn-primary"
                :disabled="busy"
                @click="doCloudAuth('login')"
              >
                🔑 Iniciar Sesión
              </button>
              <button
                type="button"
                class="tbtn"
                :disabled="busy"
                @click="doCloudAuth('register')"
              >
                ✨ Crear Cuenta
              </button>
            </div>
          </template>

          <template v-else>
            <div class="ts-toolbar">
              <button
                type="button"
                class="tbtn tbtn-primary"
                :disabled="busy"
                @click="handlePushToCloud"
              >
                ☁️ Subir "{{ saveName || currentProjectName }}"
              </button>
              <button type="button" class="tbtn" :disabled="busy" @click="refreshCloud">
                🔄 Sincronizar
              </button>
              <button type="button" class="tbtn gact-danger" @click="logoutCloud">
                Salir
              </button>
            </div>
          </template>

          <div v-if="cloudStatus" class="cloud-status">{{ cloudStatus }}</div>
        </div>

        <div v-if="cloudProjects.length > 0" class="proj-list">
          <div v-for="proj in cloudProjects" :key="proj.id" class="proj-card">
            <div class="proj-info">
              <div class="proj-name">☁️ {{ proj.name }}</div>
              <div class="proj-meta mono">
                {{ proj.pointCount }} pts · UTM {{ proj.utmZone }}N · {{ formatDate(proj.updatedAt) }}
              </div>
            </div>
            <div class="proj-actions">
              <button type="button" class="tbtn tbtn-primary tbtn-xs" @click="loadRecord(proj)">
                Abrir
              </button>
              <button
                type="button"
                class="gact gact-danger"
                @click="handleDeleteCloud(proj.id)"
              >
                🗑️
              </button>
            </div>
          </div>
        </div>
        <div v-else class="ts-hint">
          Incluye backend listo para Docker en <code>vps-api/</code> (Node + SQLite + JWT). Despliégalo en tu VPS Contabo bajo <code>api.ricardosanjur.com</code> para sincronizar proyectos entre campo y oficina.
        </div>
      </template>
    </div>

    <div class="modal-foot">
      <button type="button" class="tbtn" @click="requestClose">Cerrar</button>
    </div>
  </dialog>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import type { SavedProjectRecord } from '@/types/survey';
import {
  cloudAuth,
  deleteCloudProject,
  listCloudProjects,
  loadCloudConfig,
  pushCloudProject,
  saveCloudConfig
} from '@/services/projectStore';

const props = defineProps<{
  open: boolean;
  currentProjectName: string;
  localProjects: SavedProjectRecord[];
  buildCurrentRecord: (name: string) => SavedProjectRecord;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'save-local', name: string): void;
  (e: 'delete-local', id: string): void;
  (e: 'load-project', record: SavedProjectRecord): void;
  (e: 'export-json', name: string): void;
  (e: 'import-json', file: File): void;
}>();

const dialogEl = ref<HTMLDialogElement | null>(null);
const jsonFileInput = ref<HTMLInputElement | null>(null);
const tab = ref<'local' | 'cloud'>('local');
const saveName = ref('');
const password = ref('');
const busy = ref(false);
const cloudStatus = ref('');
const cloudProjects = ref<SavedProjectRecord[]>([]);
const cloudCfg = reactive(loadCloudConfig());
let pressedOutside = false;

watch(
  () => props.open,
  (isOpen) => {
    const el = dialogEl.value;
    if (!el) return;
    if (isOpen) {
      saveName.value = props.currentProjectName;
      cloudStatus.value = '';
      if (!el.open) el.showModal();
      if (cloudCfg.token) refreshCloud();
    } else if (el.open) {
      el.close();
    }
  }
);

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('es-PA', {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return iso;
  }
}

function handleSaveLocal() {
  const n = saveName.value.trim() || props.currentProjectName || 'Proyecto_CAD';
  emit('save-local', n);
}

function loadRecord(rec: SavedProjectRecord) {
  emit('load-project', rec);
  requestClose();
}

function triggerJsonImport() {
  jsonFileInput.value?.click();
}

function onJsonFileSelected(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const f = input.files?.[0];
  if (f) {
    emit('import-json', f);
    input.value = '';
    requestClose();
  }
}

async function doCloudAuth(mode: 'login' | 'register') {
  if (!cloudCfg.email.trim() || !password.value) {
    cloudStatus.value = '⚠️ Ingresa tu correo y contraseña.';
    return;
  }
  busy.value = true;
  cloudStatus.value = 'Conectando con VPS Contabo...';
  const res = await cloudAuth(cloudCfg.apiBaseUrl, mode, cloudCfg.email.trim(), password.value);
  busy.value = false;
  if (!res.ok) {
    cloudStatus.value = `⚠️ ${res.error}`;
    return;
  }
  cloudCfg.token = res.token;
  cloudCfg.email = res.email;
  password.value = '';
  saveCloudConfig(cloudCfg);
  cloudStatus.value = `✅ Sesión iniciada como ${res.email}.`;
  await refreshCloud();
}

async function refreshCloud() {
  if (!cloudCfg.token) return;
  busy.value = true;
  const res = await listCloudProjects(cloudCfg);
  busy.value = false;
  if (!res.ok) {
    cloudStatus.value = `⚠️ ${res.error}`;
    return;
  }
  cloudProjects.value = res.projects;
  cloudStatus.value = `☁️ ${res.projects.length} proyectos sincronizados desde ${cloudCfg.apiBaseUrl}.`;
}

async function handlePushToCloud() {
  busy.value = true;
  const rec = props.buildCurrentRecord(saveName.value.trim() || props.currentProjectName);
  const res = await pushCloudProject(cloudCfg, rec);
  busy.value = false;
  if (!res.ok) {
    cloudStatus.value = `⚠️ ${res.error}`;
    return;
  }
  cloudStatus.value = `✅ "${rec.name}" guardado en la nube Contabo.`;
  await refreshCloud();
}

async function handleDeleteCloud(id: string) {
  busy.value = true;
  const res = await deleteCloudProject(cloudCfg, id);
  busy.value = false;
  if (!res.ok) {
    cloudStatus.value = `⚠️ ${res.error || 'Error eliminando'}`;
    return;
  }
  await refreshCloud();
}

function logoutCloud() {
  cloudCfg.token = '';
  cloudProjects.value = [];
  saveCloudConfig(cloudCfg);
  cloudStatus.value = 'Sesión cerrada.';
}

function requestClose() {
  const el = dialogEl.value;
  if (el?.open) el.close();
  emit('close');
}

function onNativeClose() {
  if (dialogEl.value) dialogEl.value.returnValue = '';
  emit('close');
}

function isPointerOutside(e: PointerEvent): boolean {
  const el = dialogEl.value;
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
}

function onPointerDown(e: PointerEvent) {
  if (!('closedBy' in HTMLDialogElement.prototype)) pressedOutside = isPointerOutside(e);
}

function onPointerUp(e: PointerEvent) {
  if (!('closedBy' in HTMLDialogElement.prototype) && pressedOutside && isPointerOutside(e)) {
    requestClose();
  }
  pressedOutside = false;
}
</script>
