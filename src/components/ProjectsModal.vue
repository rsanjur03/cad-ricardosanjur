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
      <h1 id="projects-dialog-title" class="dialog-h1">☁️ Proyectos · Local y Cloudflare R2</h1>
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
          ☁️ Nube Cloudflare R2 {{ isCloudReady ? `(${cloudProjects.length})` : '' }}
        </button>
      </div>

      <!-- Barra de nombre del proyecto (compartida) -->
      <div class="proj-save-bar">
        <input
          v-model="saveName"
          type="text"
          class="ts-input"
          placeholder="Nombre del proyecto (ej. Finca_Boquete_2026)"
          autofocus
        />
        <button
          v-if="tab === 'local'"
          type="button"
          class="tbtn tbtn-primary"
          @click="handleSaveLocal"
        >
          💾 Guardar Local
        </button>
        <button
          v-else
          type="button"
          class="tbtn tbtn-primary"
          :disabled="!isCloudReady || busy"
          @click="handleSaveR2"
        >
          ☁️ Guardar en R2
        </button>
      </div>

      <!-- TAB LOCAL -->
      <template v-if="tab === 'local'">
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

      <!-- TAB NUBE CLOUDFLARE R2 + ZERO TRUST ACCESS -->
      <template v-else>
        <div class="cat-box">
          <div class="cat-box-head">
            <span class="cat-box-title">Estado Cloudflare Zero Trust + R2</span>
            <button type="button" class="gact" :disabled="busy" @click="checkCloudStatus">
              🔄 Verificar
            </button>
          </div>

          <div class="cf-status-grid">
            <div class="cf-status-item">
              <span class="anati-lbl">Identidad (Zero Trust Access)</span>
              <span class="cf-badge" :class="cfStatus.authenticated ? 'ok' : 'warn'">
                {{
                  cfStatus.authenticated
                    ? `✅ ${cfStatus.email}`
                    : cfStatus.accessGateDetected
                      ? '🔒 Protegido · Inicia sesión'
                      : '⚠️ Sin sesión Zero Trust'
                }}
              </span>
            </div>
            <div class="cf-status-item">
              <span class="anati-lbl">Almacenamiento (R2 Binding)</span>
              <span class="cf-badge" :class="cfStatus.r2Configured ? 'ok' : 'warn'">
                {{
                  cfStatus.r2Configured
                    ? '✅ PROJECTS_BUCKET listo'
                    : cfStatus.accessGateDetected
                      ? '🔒 Se valida al iniciar sesión'
                      : '⚠️ Falta PROJECTS_BUCKET'
                }}
              </span>
            </div>
          </div>

          <div class="ts-toolbar">
            <a
              v-if="!cfStatus.authenticated"
              :href="cfStatus.loginUrl"
              class="tbtn tbtn-primary cf-logout-link"
              title="Iniciar sesión con Cloudflare Zero Trust Access (solo correos autorizados)"
            >
              🔑 Iniciar Sesión Cloudflare
            </a>
            <template v-else>
              <button v-if="isCloudReady" type="button" class="tbtn" :disabled="busy" @click="refreshR2List">
                🔄 Actualizar Lista R2
              </button>
              <a :href="cfStatus.logoutUrl" class="tbtn gact-danger cf-logout-link">
                Cerrar Sesión Zero Trust
              </a>
            </template>
          </div>

          <div v-if="cloudMessage" class="cloud-status">{{ cloudMessage }}</div>
        </div>

        <!-- Lista de proyectos en Cloudflare R2 -->
        <template v-if="isCloudReady">
          <div v-if="cloudProjects.length === 0" class="ts-empty">
            <p>Tu bucket Cloudflare R2 todavía no tiene proyectos guardados.</p>
            <p class="ts-empty-sub">
              Pulsa <strong>☁️ Guardar en R2</strong> arriba para respaldar este levantamiento en tu cuenta <strong>{{ cfStatus.email }}</strong>.
            </p>
          </div>

          <div v-else class="proj-list">
            <div v-for="proj in cloudProjects" :key="proj.id" class="proj-card">
              <div class="proj-info">
                <div class="proj-name">☁️ {{ proj.name }}</div>
                <div class="proj-meta mono">
                  {{ proj.pointCount }} pts · UTM {{ proj.utmZone }}N
                  <span v-if="proj.sizeBytes">· {{ (proj.sizeBytes / 1024).toFixed(1) }} KB</span>
                  · {{ formatDate(proj.updatedAt) }}
                </div>
              </div>
              <div class="proj-actions">
                <button
                  type="button"
                  class="tbtn tbtn-primary tbtn-xs"
                  :disabled="busy"
                  @click="handleOpenR2Project(proj)"
                >
                  Abrir
                </button>
                <button
                  type="button"
                  class="gact gact-danger"
                  :disabled="busy"
                  title="Eliminar de Cloudflare R2"
                  @click="handleDeleteR2(proj.id)"
                >
                  🗑️
                </button>
              </div>
            </div>
          </div>
        </template>

        <!-- Guía rápida de activación en Cloudflare Dashboard (cuando corre en localhost o falta binding/Access) -->
        <div v-else class="cf-setup-box">
          <div class="cf-setup-title">Activación en Cloudflare (2 pasos, $0 Free Tier)</div>
          <ol class="cf-setup-steps">
            <li>
              <strong>Bucket R2</strong>: En Cloudflare Dashboard → <em>R2 Object Storage</em> → crea el bucket <code>cad-ricardosanjur-projects</code>. Luego ve a tu proyecto Pages → <em>Settings → Bindings → Add → R2 bucket</em> con nombre de variable <code>PROJECTS_BUCKET</code>.
            </li>
            <li>
              <strong>Usuarios Zero Trust</strong>: En <em>Zero Trust → Access → Applications → Add an application → Self-hosted</em>, protege <code>cad.ricardosanjur.com</code> (o solo la ruta <code>/api/*</code>) con los correos autorizados (hasta 50 usuarios gratis con OTP o Google).
            </li>
          </ol>
          <div class="cf-setup-note">
            Opcional: para verificación criptográfica RS256 estricta del JWT, agrega las variables de entorno <code>CF_ACCESS_TEAM_DOMAIN</code> y <code>CF_ACCESS_AUD</code> en Pages.
          </div>
        </div>
      </template>
    </div>

    <div class="modal-foot">
      <button type="button" class="tbtn" @click="requestClose">Cerrar</button>
    </div>
  </dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import type { SavedProjectRecord } from '@/types/survey';
import {
  deleteR2Project,
  fetchCloudflareStatus,
  listR2Projects,
  loadR2Project,
  saveR2Project,
  type CloudProjectSummary,
  type CloudflareAccessStatus
} from '@/services/projectStore';

const props = defineProps<{
  open: boolean;
  initialTab?: 'local' | 'cloud';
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
const busy = ref(false);
const cloudMessage = ref('');
const cloudProjects = ref<CloudProjectSummary[]>([]);
const cfStatus = reactive<CloudflareAccessStatus>({
  available: false,
  accessGateDetected: false,
  authenticated: false,
  email: null,
  jwtVerified: false,
  r2Configured: false,
  loginUrl: '/api/login',
  logoutUrl: '/cdn-cgi/access/logout'
});
let pressedOutside = false;

const isCloudReady = computed(() => cfStatus.authenticated && cfStatus.r2Configured);

watch(
  () => props.open,
  (isOpen) => {
    const el = dialogEl.value;
    if (!el) return;
    if (isOpen) {
      if (props.initialTab) tab.value = props.initialTab;
      saveName.value = props.currentProjectName;
      cloudMessage.value = '';
      if (!el.open) el.showModal();
      checkCloudStatus();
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

async function checkCloudStatus() {
  busy.value = true;
  const st = await fetchCloudflareStatus();
  Object.assign(cfStatus, st);
  busy.value = false;
  if (st.authenticated && st.r2Configured) {
    await refreshR2List();
  } else if (st.authReason === 'jwt_aud_mismatch') {
    cloudMessage.value = '⚠️ Zero Trust respondió, pero el secreto CF_ACCESS_AUD no coincide con el AUD Tag de esta aplicación.';
  } else if (st.authReason === 'jwt_certs_error') {
    cloudMessage.value = '⚠️ No se pudieron descargar las llaves públicas de CF_ACCESS_TEAM_DOMAIN. Verifica que sea <tu-equipo>.cloudflareaccess.com.';
  } else if (st.authReason === 'no_access_headers' && st.r2Configured) {
    cloudMessage.value = 'ℹ️ R2 está listo, pero esta URL aún no está siendo interceptada por Zero Trust Access (verifica el dominio cad.ricardosanjur.com y el path api/*).';
  }
}

async function refreshR2List() {
  if (!isCloudReady.value) return;
  busy.value = true;
  const res = await listR2Projects();
  busy.value = false;
  if (!res.ok) {
    cloudMessage.value = `⚠️ ${res.error}`;
    return;
  }
  cloudProjects.value = res.projects;
  cloudMessage.value = `☁️ ${res.projects.length} proyectos sincronizados en R2 (${cfStatus.email}).`;
}

async function handleSaveR2() {
  if (!isCloudReady.value) return;
  busy.value = true;
  const cleanName = saveName.value.trim() || props.currentProjectName || 'Proyecto_CAD';
  const rec = props.buildCurrentRecord(cleanName);
  // Reuse existing cloud project ID if a project with same name already exists in R2
  const match = cloudProjects.value.find((p) => p.name.toLowerCase() === cleanName.toLowerCase());
  if (match) rec.id = match.id;
  const res = await saveR2Project(rec);
  busy.value = false;
  if (!res.ok) {
    cloudMessage.value = `⚠️ ${res.error}`;
    return;
  }
  cloudMessage.value = `✅ "${cleanName}" guardado en Cloudflare R2.`;
  await refreshR2List();
}

async function handleOpenR2Project(summary: CloudProjectSummary) {
  busy.value = true;
  cloudMessage.value = `Descargando "${summary.name}" desde Cloudflare R2...`;
  const res = await loadR2Project(summary.id);
  busy.value = false;
  if (!res.ok) {
    cloudMessage.value = `⚠️ ${res.error}`;
    return;
  }
  loadRecord(res.project);
}

async function handleDeleteR2(id: string) {
  busy.value = true;
  const res = await deleteR2Project(id);
  busy.value = false;
  if (!res.ok) {
    cloudMessage.value = `⚠️ ${res.error || 'Error eliminando en R2'}`;
    return;
  }
  cloudMessage.value = '🗑️ Proyecto eliminado de Cloudflare R2.';
  await refreshR2List();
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
