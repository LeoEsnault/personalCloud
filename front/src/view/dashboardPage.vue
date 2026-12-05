<template>
  <div class="max-w-4xl mx-auto p-6 font-sans text-gray-800">
    
    <header class="flex justify-end mb-6">
      <button 
        @click="logout" 
        class="bg-red-500 hover:bg-red-600 text-white px-4 py-2 rounded-lg font-medium transition-all text-sm shadow-sm active:scale-95"
      >
        Se déconnecter
      </button>
    </header>

    <div class="bg-white rounded-2xl shadow-sm border border-gray-200 p-6">
      
      <div 
        class="flex items-center justify-between mb-6 cursor-pointer select-none group" 
        @click="showDisks = !showDisks"
      >
        <h2 class="flex items-center gap-3 text-2xl font-bold">
          <Icon 
            icon="clarity:hard-disk-solid-badged" 
            width="40" 
            class="text-blue-600"
          />
          <span class="text-black">Disques</span>
        </h2>
        <Icon 
          :icon="showDisks ? 'mdi:chevron-up' : 'mdi:chevron-down'" 
          width="28" 
          class="text-gray-400 group-hover:text-blue-500 transition-colors"
        />
      </div>

      <div v-show="showDisks" class="space-y-8 animate-in fade-in slide-in-from-top-2 duration-300">
        <div v-if="filteredDisks.length" class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div 
            v-for="(disk, index) in filteredDisks" 
            :key="index"
            @click="handleDiskClick(disk)"
            class="cursor-pointer group bg-gray-50 border rounded-xl p-5 transition-all"
            :class="selectionedDisk === disk._mounted ? 'border-blue-500 bg-blue-50 shadow-sm' : 'border-gray-200 hover:bg-white hover:shadow-md'"
          >
            <div class="flex items-center gap-3 mb-4">
              <Icon 
                icon="icon-park-solid:data" 
                width="28" 
                class="text-blue-600"
              />
              <span class="font-bold truncate text-gray-700">{{ disk._mounted }}</span>
            </div>
            
            <div class="flex justify-between items-center text-sm text-gray-500 mb-2 font-medium">
              <span>{{ formatGB(disk._used) }} Go / {{ formatGB(disk._blocks) }} Go</span>
              <span class="bg-white px-2 py-0.5 rounded border border-gray-100 text-xs shadow-sm">{{ disk._capacity }}</span>
            </div>

            <div class="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
              <div 
                class="bg-blue-500 h-2 rounded-full transition-all duration-700" 
                :style="{ width: disk._capacity }"
              ></div>
            </div>
          </div>
        </div>
        
        <div v-if="selectionedDisk" class="pt-6 border-t border-gray-100">
          <div class="flex items-center justify-between mb-4">
            <div class="flex items-center gap-2 font-bold text-gray-700">
              <Icon icon="material-symbols:folder-open" width="24" class="text-blue-600" />
              <h3>Racine : {{ selectionedDisk }}</h3>
            </div>
            <button @click="startImportAtCurrentPath('')" class="text-blue-600 font-medium text-sm">Importer ici</button>
          </div>
          
          <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            <div 
              v-for="(file, index) in filesList" 
              :key="file.name || file"
              @click="openFile(file)"
              @contextmenu.prevent="openContextMenu($event, file, false)"
              @touchstart="onTouchStartMenu($event, file, false)"
              @touchend="onTouchEndMenu"
              class="flex items-center gap-2 p-3 rounded-lg hover:bg-gray-50 text-sm transition-all cursor-pointer group border border-transparent select-none active:scale-95"
              :class="fileSelected === (file.name || file) ? 'bg-blue-50 text-blue-700 border-blue-100' : 'text-gray-600'"
            >
              <div v-if="isVideo(file.name || file)"
                :ref="element => attachVisibilityObserver(element, file.name || file, false)"
                :title="thumbnailErrors[thumbnailKey(file.name || file, false)] || ''"
                class="relative w-14 h-14 shrink-0 overflow-hidden rounded bg-gray-800 flex items-center justify-center">
                <img v-if="thumbnailsUrls[thumbnailKey(file.name || file, false)]"
                  :src="thumbnailsUrls[thumbnailKey(file.name || file, false)]" :alt="file.name || file"
                  class="w-full h-full object-cover" />
                <Icon icon="mdi:play-circle" width="24" class="absolute text-white drop-shadow" />
              </div>
              <Icon v-else icon="ic:baseline-folder" class="shrink-0 text-blue-500 group-hover:scale-110 transition-transform" width="22" />
              <span class="truncate font-medium">{{ file.name || file }}</span>
            </div>
          </div>
          <p v-if="!filesList.length" class="text-sm text-gray-500">Ce disque est vide.</p>
        </div>

        <div v-if="fileSelected" class="pt-6 border-t-2 border-blue-100 bg-blue-50/30 p-4 rounded-xl">
          <div class="flex items-center justify-between mb-4">
            <div class="flex items-center gap-2 text-gray-900 font-bold">
              <Icon icon="material-symbols:folder-special" width="24" class="text-blue-600" />
              <h3 class="truncate">{{ fileSelected }}</h3>
            </div>
            <div class="flex items-center gap-3">
              <button @click="startImportAtCurrentPath(fileSelected)" class="text-blue-600 font-medium text-sm">Importer ici</button>
              <button @click="closeFolder" class="text-red-400 hover:text-red-600 transition-colors">
                <Icon icon="mdi:close-box" width="24" />
              </button>
            </div>
          </div>
       
            <div
              class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 flex-1 overflow-y-auto"
              ref="gridContainer"
            >
           <div
              v-for="(item, index) in subFilesList"
              :key="item.name || item"
              @click="openFile(item, true)"
              @contextmenu.prevent="openContextMenu($event, item, true)"
              @touchstart="onTouchStartMenu($event, item, true)"
              @touchend="onTouchEndMenu"
              class="flex items-center transition-all select-none active:scale-95 overflow-hidden border border-gray-100 rounded-lg bg-white shadow-sm group hover:border-blue-400"
              :class="isVisualMedia(item.name || item) && thumbnailsUrls[thumbnailKey(item.name || item, true)] ? 'p-0' : 'p-3 gap-2'"
            >
              <!-- Pour les images et vidéos -->
              <div
                v-if="isVisualMedia(item.name || item)"
                :ref="(containerElement) => attachVisibilityObserver(containerElement, item.name || item, true)"
                class="relative w-full aspect-square overflow-hidden"
              >
                <img
                  v-if="thumbnailsUrls[thumbnailKey(item.name || item, true)]"
                  :src="thumbnailsUrls[thumbnailKey(item.name || item, true)]"
                  :alt="item.name || item"
                  class="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300"
                />
                
                <div v-else-if="thumbnailErrors[thumbnailKey(item.name || item, true)]" class="w-full h-full flex flex-col items-center justify-center bg-gray-50 text-xs text-red-600">
                  <Icon v-if="isVideo(item.name || item)" icon="mdi:play-circle" width="28" />
                  {{ thumbnailErrors[thumbnailKey(item.name || item, true)] }}
                </div>
                <div v-else class="w-full h-full flex items-center justify-center bg-gray-50">
                  <Icon
                    icon="mdi:loading"
                    class="animate-spin text-blue-400"
                    width="20"
                  />
                </div>
                <template v-if="isVideo(item.name || item) && thumbnailsUrls[thumbnailKey(item.name || item, true)]">
                  <Icon icon="mdi:play-circle" width="36" class="absolute inset-0 m-auto text-white drop-shadow" />
                  <span class="absolute bottom-0 inset-x-0 bg-black/60 text-white text-xs truncate px-2 py-1">{{ item.name || item }}</span>
                </template>
              </div>

              <!-- Pour les autres types -->
              <div
                v-else
                class="w-10 h-10 shrink-0 flex items-center justify-center rounded bg-gray-50 border border-gray-100"
              >
                <Icon
                  :icon="isFile(item.name || item) ? 'vscode-icons:default-file' : 'ic:baseline-folder'"
                  width="22"
                  class="group-hover:rotate-12 transition-transform"
                  :class="!isFile(item.name || item) ? 'text-blue-500' : ''"
                />
              </div>

              <span
                v-if="!(isVisualMedia(item.name || item) && thumbnailsUrls[thumbnailKey(item.name || item, true)])"
                class="truncate font-medium flex-1 text-sm text-gray-600"
              >
                {{ item.name || item }}
              </span>
            </div>
            </div>
            <p v-if="!subFilesList.length" class="text-sm text-gray-500">Ce dossier est vide.</p>
        </div>
      </div>
<!-- Context Menu -->
      <div 
        v-if="contextMenu.show" 
        class="fixed inset-0 z-100 flex items-center justify-center bg-black/40 backdrop-blur-sm"
        @click="closeContextMenu"
      >
        <div 
          class="bg-white rounded-2xl shadow-2xl w-80 overflow-hidden transform transition-all animate-in zoom-in-95 duration-200"
          @click.stop
        >
          <div class="px-5 py-4 bg-gray-50 border-b border-gray-100">
            <p class="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Élément sélectionné</p>
            <p class="text-sm font-bold text-blue-700 truncate">{{ contextMenu.item?.name || contextMenu.item }}</p>
          </div>

          <!-- Modal import / telechargement -->
          <div class="p-2 space-y-1">
            <button 
              @click="handleGlobalDownload"
              class="w-full text-left px-4 py-3 hover:bg-blue-50 text-gray-700 rounded-xl flex items-center gap-4 transition-colors group"
            >
              <div class="p-2 bg-blue-100 rounded-lg group-hover:bg-blue-600 transition-colors">
                <Icon 
                  :icon="isFile(contextMenu.item?.name || contextMenu.item) ? 'mdi:file-download' : 'mdi:folder-zip'" 
                  width="20" 
                  class="text-blue-600 group-hover:text-white" 
                />
              </div>
              <div>
                <p class="font-bold text-sm text-gray-800">Télécharger</p>
                <p class="text-[10px] text-gray-400 font-medium">
                  {{ isFile(contextMenu.item?.name || contextMenu.item) ? 'Fichier brut' : 'Archive compressée (.zip)' }}
                </p>
              </div>
            </button>

            <button 
              @click="actionImport"
              class="w-full text-left px-4 py-3 hover:bg-emerald-50 text-gray-700 rounded-xl flex items-center gap-4 transition-colors group"
            >
              <div class="p-2 bg-emerald-100 rounded-lg group-hover:bg-emerald-600 transition-colors">
                <Icon icon="mdi:file-upload" width="20" class="text-emerald-600 group-hover:text-white" />
              </div>
              <div>
                <p class="font-bold text-sm text-gray-800">Importer un fichier</p>
                <p class="text-[10px] text-gray-400 font-medium">Ajouter des fichiers à ce répertoire</p>
              </div>
            </button>
              <button 
              @click="actionImportFolder"
              class="w-full text-left px-4 py-3 hover:bg-emerald-50 text-gray-700 rounded-xl flex items-center gap-4 transition-colors group"
              v-if="isDesktop"
            >
              <div class="p-2 bg-emerald-100 rounded-lg group-hover:bg-emerald-600 transition-colors">
                <Icon icon="mdi:file-upload" width="20" class="text-emerald-600 group-hover:text-white" />
              </div>
              <div>
                <p class="font-bold text-sm text-gray-800">Importer un dossier</p>
                <p class="text-[10px] text-gray-400 font-medium">Ajouter un dossier à ce répertoire</p>
              </div>
            </button>

            <div class="pt-2">
              <button 
                @click="closeContextMenu" 
                class="w-full py-3 text-red-500 font-black text-xs uppercase tracking-tighter hover:bg-red-50 rounded-xl transition-colors"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      </div>
<!-- Hidden File Input -->
     <input 
      type="file" 
      ref="fileInput" 
      multiple 
      class="hidden"
      @change="handleFileUpload" 
      :disabled="uploadProgress.active"
    />
    <div v-if="uploadProgress.active" class="mt-4 text-sm text-gray-700" role="status">
      Envoi : {{ uploadProgress.completed }} / {{ uploadProgress.total }} fichiers —
      {{ uploadPercent }} %
      <progress class="w-full" :value="uploadPercent" max="100"></progress>
    </div>
    </div>
<!-- Media Preview Modal -->
    <div 
      v-if="previewMedia.url" 
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-md"
      @click="closeMedia"
    >
      <div 
        ref="mediaContainer" 
        class="relative flex items-center justify-center w-full h-full max-w-7xl max-h-screen p-4 group" 
        @click.stop
        @touchstart="handleTouchStart"
        @touchend="handleTouchEnd"
      >
        <div class="absolute top-4 left-0 right-0 px-6 flex justify-between items-center transition-opacity z-20">
          <div class="bg-black/60 backdrop-blur-md text-white px-4 py-2 rounded-full text-xs font-bold border border-white/10">
            {{ currentMediaIndex + 1 }} / {{ currentMediaList.length }}
          </div>
          <div class="flex gap-4 bg-black/60 backdrop-blur-md p-2 rounded-2xl border border-white/10">
            <button @click.stop="toggleFullscreen" class="text-white hover:text-blue-400 transition-colors" title="Plein écran">
              <Icon icon="mdi:fullscreen" width="30" />
            </button>
            <button @click.stop="closeMedia" class="text-white hover:text-red-500 transition-colors" title="Fermer">
              <Icon icon="mdi:close-circle" width="30" />
            </button>
          </div>
        </div>

        <button 
          v-if="currentMediaIndex > 0"
          @click.stop="prevMedia"
          class="absolute left-6 top-1/2 -translate-y-1/2 bg-transparent  hover:transform hover:scale-110   text-white p-4 rounded-full transition-all z-20"
        >
          <Icon icon="mdi:chevron-left" width="36" />
        </button>

        <img 
          v-if="previewMedia.type === 'image'" 
          :src="previewMedia.url" 
          class="max-w-full max-h-full object-contain rounded-lg shadow-2xl select-none animate-in fade-in zoom-in-95 duration-300" 
          draggable="false"
        />

        <video 
          v-else-if="previewMedia.type === 'video'" 
          :src="previewMedia.url" 
          controls 
          autoplay
          @error="toast.error('Impossible de lire cette vidéo')"
          class="max-w-full max-h-full rounded-lg shadow-2xl outline-none"
        ></video>

        <button 
          v-if="currentMediaIndex < currentMediaList.length - 1"
          @click.stop="nextMedia"
          class="absolute right-6 top-1/2 -translate-y-1/2 bg-transparent  hover:transform hover:scale-110  text-white p-4 rounded-full transition-all z-20"
        >
          <Icon icon="mdi:chevron-right" width="36" />
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router'; 
import { useAuthStore } from '@/stores/auth.store';
import { useDiskStore } from '@/stores/disk.store';
import { Icon } from '@iconify/vue';
import { toast } from 'vue3-toastify';
import { transferFile } from '@/stores/file-transfer';

// --- STORES & ROUTER ---
const router = useRouter();
const authStore = useAuthStore();
const diskStore = useDiskStore();

// --- STATES ---
const diskUtil = ref([]);
const showDisks = ref(false);
const osMachine = ref('');
const selectionedDisk = ref(null);
const filesList = ref([]);
const fileSelected = ref(null);
const subFilesList = ref([]);
const previewMedia = ref({ type: null, url: null });
const mediaContainer = ref(null);
const currentMediaList = ref([]);
const currentMediaIndex = ref(-1);
const isMediaSubLevel = ref(false);
const thumbnailsUrls = ref({});
const thumbnailErrors = ref({});
const uploadProgress = ref({ active: false, total: 0, completed: 0, bytes: 0, totalBytes: 0 });
const uploadPercent = computed(() => uploadProgress.value.totalBytes
  ? Math.round(uploadProgress.value.bytes * 100 / uploadProgress.value.totalBytes)
  : (uploadProgress.value.completed === uploadProgress.value.total ? 100 : 0));

// détection iphone
const isDesktop = computed(() => {
  return !/iPhone|iPad|iPod/i.test(navigator.userAgent);
});

const fileInput = ref(null);
let uploadTarget = '';
const contextMenu = ref({ show: false, item: null, isSubLevel: false });
let longPressTimer = null;

// Variables pour le swipe
let touchStartX = 0;
let touchEndX = 0;

// --- HELPERS ---
const isImage = (name) => /\.(jpg|jpeg|png|gif|webp|svg|heic|heif)$/i.test(name);
const isVideo = (name) => /\.(mp4|webm|ogg|mov|mkv)$/i.test(name);
const isVisualMedia = (name) => isImage(name) || isVideo(name);
const thumbnailKey = (name, isSubLevel) => isSubLevel && fileSelected.value ? `${fileSelected.value}/${name}` : name;
const isFile = (name) => {
  const fileName = typeof name === 'object' ? name.name : name;
  return /\.[a-zA-Z0-9]+$/.test(fileName);
};

let thumbnailGeneration = 0;
let thumbnailActive = 0;
let thumbnailController = new AbortController();
let thumbnailQueue = [];
const thumbnailPending = new Set();

const pumpThumbnails = () => {
  while (thumbnailActive < 3 && thumbnailQueue.length) {
    const { fileName, key, disk, filePath, generation, signal } = thumbnailQueue.shift();
    thumbnailActive++;
    diskStore.getThumbnail(disk, filePath, false, signal).then(blob => {
      if (generation === thumbnailGeneration) thumbnailsUrls.value[key] = URL.createObjectURL(blob);
    }).catch(error => {
      if (generation === thumbnailGeneration && !signal.aborted) {
        console.error('Erreur miniature :', fileName, error);
        thumbnailErrors.value[key] = isVideo(fileName) ? 'Aperçu vidéo indisponible' :
          (error.response?.status === 422 ? 'Image trop grande' : 'Aperçu indisponible');
      }
    }).finally(() => {
      thumbnailActive--;
      if (generation === thumbnailGeneration) thumbnailPending.delete(key);
      pumpThumbnails();
    });
  }
};

const visibilityObserver = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    const fileName = entry.target.dataset.fileName;
    const key = entry.target.dataset.thumbnailKey;
    if (!entry.isIntersecting || !fileName || !key || thumbnailsUrls.value[key] ||
        thumbnailErrors.value[key] || thumbnailPending.has(key)) return;
    thumbnailPending.add(key);
    thumbnailQueue.push({
      fileName, key, disk: selectionedDisk.value,
      filePath: key,
      generation: thumbnailGeneration, signal: thumbnailController.signal,
    });
  });
  pumpThumbnails();
}, { rootMargin: '200px' });

/**
 * Attache l'élément du DOM à l'observateur de visibilité
 * @param {HTMLElement} htmlElement - L'élément de la grille
 * @param {string} fileName - Le nom du fichier associé
 */
const attachVisibilityObserver = (htmlElement, fileName, isSubLevel) => {
  if (htmlElement) {
    htmlElement.dataset.fileName = fileName;
    htmlElement.dataset.thumbnailKey = thumbnailKey(fileName, isSubLevel);
    visibilityObserver.observe(htmlElement);
  }
};

const resetThumbnails = () => {
  thumbnailGeneration++;
  thumbnailController.abort();
  thumbnailController = new AbortController();
  visibilityObserver.disconnect();
  thumbnailQueue = [];
  thumbnailPending.clear();
  Object.values(thumbnailsUrls.value).forEach(url => URL.revokeObjectURL(url));
  thumbnailsUrls.value = {};
  thumbnailErrors.value = {};
};

// --- GESTION DU MENU D'ACTIONS (Context Menu) ---
const openContextMenu = (e, item, isSubLevel) => {
  e.preventDefault();
  contextMenu.value = { show: true, item, isSubLevel };
};

const closeContextMenu = () => { contextMenu.value.show = false; };

const onTouchStartMenu = (e, item, isSubLevel) => {
  longPressTimer = setTimeout(() => openContextMenu(e, item, isSubLevel), 600);
};

const onTouchEndMenu = () => clearTimeout(longPressTimer);

// --- TÉLÉCHARGEMENT (Fichier & Dossier) ---
const handleGlobalDownload = async () => {
  const { item, isSubLevel } = contextMenu.value;
  const name = item?.name || item;
  const pathToSend = isSubLevel && fileSelected.value ? `${fileSelected.value}/${name}` : name;
  const isFileItem = isFile(name);

  closeContextMenu();
  const idToast = toast.loading(isFileItem ? `Téléchargement de ${name}...` : `Préparation du ZIP de ${name}...`);

  try {
    let blob;
    let extension = '';

    if (isFileItem) {
      blob = await diskStore.getMediaFile(selectionedDisk.value, pathToSend);
    } else {
      // Appel vers une route de compression côté backend
      blob = await diskStore.downloadFolderAsZip(selectionedDisk.value, pathToSend);
      extension = '.zip';
    }

    const url = window.URL.createObjectURL(new Blob([blob]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', isFileItem ? name : `${name}${extension}`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);

    toast.update(idToast, { render: "Succès !", type: "success", isLoading: false, autoClose: 2000 });
  } catch (error) {
    console.error(error);
    toast.update(idToast, { render: "Échec du téléchargement", type: "error", isLoading: false, autoClose: 3000 });
  }
};

// --- IMPORTATION ---
const actionImport = () => {
  const { item, isSubLevel } = contextMenu.value;
  const name = item?.name || item;
  uploadTarget = isFile(name) ? (isSubLevel ? fileSelected.value : '') :
    (isSubLevel && fileSelected.value ? `${fileSelected.value}/${name}` : name);
  closeContextMenu();
  fileInput.value.removeAttribute('webkitdirectory');
  fileInput.value.removeAttribute('mozdirectory');
  fileInput.value.click();
};

const actionImportFolder = () => {
  const { item, isSubLevel } = contextMenu.value;
  const name = item?.name || item;
  uploadTarget = isFile(name) ? (isSubLevel ? fileSelected.value : '') :
    (isSubLevel && fileSelected.value ? `${fileSelected.value}/${name}` : name);
  closeContextMenu();
  fileInput.value.setAttribute('webkitdirectory', '');
  fileInput.value.setAttribute('mozdirectory', '');
  fileInput.value.click();
};

const startImportAtCurrentPath = path => {
  uploadTarget = path || '';
  fileInput.value.removeAttribute('webkitdirectory');
  fileInput.value.removeAttribute('mozdirectory');
  fileInput.value.click();
};

const handleFileUpload = async (event) => {
  const files = Array.from(event.target.files);
  if (!files.length) return;
  const disk = selectionedDisk.value;
  const target = uploadTarget;
  const progress = new Array(files.length).fill(0);
  const errors = [];
  const renamed = [];
  let next = 0;
  uploadProgress.value = {
    active: true, total: files.length, completed: 0, bytes: 0,
    totalBytes: files.reduce((total, file) => total + file.size, 0),
  };
  const worker = async () => {
    while (next < files.length) {
      const index = next++;
      const file = files[index];
      try {
        const result = await transferFile(diskStore, disk, target, file, bytes => {
          progress[index] = bytes;
          uploadProgress.value.bytes = progress.reduce((total, value) => total + value, 0);
        }, message => toast.info(message, { autoClose: 8000 }));
        if (result.savedAs && result.savedAs !== file.name) renamed.push(`${file.name} → ${result.savedAs}`);
        uploadProgress.value.completed++;
      } catch (error) {
        console.error('Erreur de transfert :', file.name, error);
        errors.push(`${file.name} : ${error.response?.data?.message || error.message}`);
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(2, files.length) }, worker));
    if (errors.length) {
      errors.forEach(message => toast.error(message, { autoClose: 10000 }));
      toast.error(`${errors.length} fichier(s) non envoyé(s). Sélectionnez-les à nouveau pour reprendre.`);
    } else {
      toast.success(`${files.length} fichier(s) envoyé(s).`);
    }
    renamed.forEach(message => toast.info(`Fichier renommé : ${message}`, { autoClose: 8000 }));
    if (selectionedDisk.value === disk) {
      filesList.value = await diskStore.getFiles(disk);
      if (fileSelected.value) subFilesList.value = await diskStore.getFileContenu(disk, fileSelected.value);
    }
  } catch (error) {
    console.error(error);
    toast.error('Impossible de mettre à jour la liste des fichiers.');
  } finally {
    uploadProgress.value.active = false;
    event.target.value = '';
  }
};

// --- NAVIGATION & RÉPERTOIRES ---
async function handleDiskClick(disk) {
  resetThumbnails();
  selectionedDisk.value = disk._mounted;
  filesList.value = []; subFilesList.value = []; fileSelected.value = null;
  try {
    filesList.value = await diskStore.getFiles(selectionedDisk.value);
  } catch (err) {
    toast.error('Accès disque impossible');
  }
}

async function openFile(file, isSubLevel = false) {
  const fileName = file.name || file;
  let pathToSend = (isSubLevel && fileSelected.value) ? `${fileSelected.value}/${fileName}` : fileName;

  if (isImage(fileName) || isVideo(fileName)) {
    const list = isSubLevel ? subFilesList.value : filesList.value;
    currentMediaList.value = list.filter(f => isImage(f.name || f) || isVideo(f.name || f));
    currentMediaIndex.value = currentMediaList.value.findIndex(f => (f.name || f) === fileName);
    isMediaSubLevel.value = isSubLevel;
    await loadMediaObject(fileName, isSubLevel);
    return;
  }

 if (isFile(fileName)) return;

  try {
    const response = await diskStore.getFileContenu(selectionedDisk.value, pathToSend);
    resetThumbnails();
    fileSelected.value = pathToSend;
    subFilesList.value = response || [];
  } catch (error) {
    toast.error('Erreur lecture dossier');
  }
}

const closeFolder = () => {
  resetThumbnails();
  subFilesList.value = [];
  fileSelected.value = null;
};

let mediaGeneration = 0;
const loadMediaObject = async (fileName, isSub) => {
  const generation = ++mediaGeneration;
  try {
    let pathToSend = (isSub && fileSelected.value) ? `${fileSelected.value}/${fileName}` : fileName;
    const type = isImage(fileName) ? 'image' : 'video';
    const url = type === 'video' ? await diskStore.getMediaUrl(selectionedDisk.value, pathToSend) :
      URL.createObjectURL(/\.(heic|heif)$/i.test(fileName)
        ? await diskStore.getThumbnail(selectionedDisk.value, pathToSend, true)
        : await diskStore.getMediaFile(selectionedDisk.value, pathToSend));
    if (generation !== mediaGeneration) {
      if (url.startsWith('blob:')) URL.revokeObjectURL(url);
      return;
    }
    if (previewMedia.value.url?.startsWith('blob:')) URL.revokeObjectURL(previewMedia.value.url);
    previewMedia.value = {
      type, url
    };
  } catch (e) {
    if (generation === mediaGeneration) {
      console.error(e);
      toast.error('Erreur de chargement média');
    }
  }
};

// --- UTILS & SYSTÈME ---
const detectOS = (disks) => {
  if (!disks?.length) return 'linux'; 
  if (disks.some(d => /^[a-zA-Z]:/.test(d._mounted))) return 'windows';
  if (disks.some(d => d._mounted.includes('/System/Volumes'))) return 'mac';
  if (disks.some(d => d._mounted === '/run')) return 'linux'; 
  return 'linux';
};

const filteredDisks = computed(() => {
  return diskUtil.value.filter(disk => {
    const mount = disk._mounted;
    if (osMachine.value === 'windows') return /^[a-zA-Z]:/.test(mount) && !/^C:\\?$/.test(mount.toUpperCase());
    if (osMachine.value === 'mac') return mount === '/System/Volumes/Data' || mount.startsWith('/Volumes/');
    if(osMachine.value === 'linux') return mount === '/' || mount.startsWith('/mnt');
    return mount.startsWith('/media/') || mount.startsWith('/mnt/');
  });
});

const formatGB = (value) => {
  if (!value) return '0.00';
  const factor = osMachine.value === 'mac' ? 1000000000 : 1073741824;
  const unit = osMachine.value === 'mac' ? 512 : (osMachine.value === 'linux' ? 1024 : 1);
  return ((value * unit) / factor).toFixed(2);
};

const nextMedia = () => {
  if (currentMediaIndex.value < currentMediaList.value.length - 1) {
    currentMediaIndex.value++;
    const next = currentMediaList.value[currentMediaIndex.value];
    loadMediaObject(next.name || next, isMediaSubLevel.value);
  }
};

const prevMedia = () => {
  if (currentMediaIndex.value > 0) {
    currentMediaIndex.value--;
    const prev = currentMediaList.value[currentMediaIndex.value];
    loadMediaObject(prev.name || prev, isMediaSubLevel.value);
  }
};

const handleTouchStart = (e) => touchStartX = e.changedTouches[0].screenX;
const handleTouchEnd = (e) => {
  touchEndX = e.changedTouches[0].screenX;
  const dist = touchStartX - touchEndX;
  if (dist > 70) nextMedia();
  else if (dist < -70) prevMedia();
};

const toggleFullscreen = async () => {
  if (!document.fullscreenElement) await mediaContainer.value?.requestFullscreen();
  else await document.exitFullscreen();
};

const closeMedia = async () => {
  mediaGeneration++;
  if (document.fullscreenElement) await document.exitFullscreen();
  if (previewMedia.value.url?.startsWith('blob:')) URL.revokeObjectURL(previewMedia.value.url);
  previewMedia.value = { type: null, url: null };
};

async function logout() {
  try {
    await authStore.logout();
  } catch (error) {
    console.error('Erreur de déconnexion :', error);
    toast.error('Impossible de révoquer la session sur le serveur.');
  } finally {
    router.push('/');
  }
}

onMounted(async () => {
  try {
    const data = await diskStore.fetchDiskUtile();
    diskUtil.value = data;
    osMachine.value = detectOS(data);
  } catch (e) {
    toast.error('Cloud hors ligne');
  }
});

onUnmounted(() => {
  mediaGeneration++;
  resetThumbnails();
  if (previewMedia.value.url?.startsWith('blob:')) URL.revokeObjectURL(previewMedia.value.url);
});

</script>

<style scoped>
.animate-in {
  animation: animate-in 0.3s ease-out;
}
@keyframes animate-in {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}
</style>