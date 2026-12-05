import { defineStore } from "pinia";
import axios from "axios";

export const useDiskStore = defineStore('disk', () => {

    async function fetchDiskUtile() {
        try {
            const response = await axios.get(`${import.meta.env.VITE_BACK_URL}/disk/getDisk`,{
                headers: {
                    Authorization: `Bearer ${localStorage.getItem('token')}`
                }
            });

            if (response.status !== 200) {
                throw new Error('Failed to fetch disk utilization');
            }
            return response.data;
        } catch (error) {
            console.error('Error fetching disk utilization:', error);
            throw error;
        }
    }

    async function getFiles(diskPath) {
        try {
            const response = await axios.get(`${import.meta.env.VITE_BACK_URL}/disk/getFiles`, {
                headers: { 
                    Authorization: `Bearer ${localStorage.getItem('token')}`
                },
             params: {diskPath}
            });
            if (response.status !== 200) {
                throw new Error('Failed to fetch files');
            }
            return response.data;
        } catch (error) {
            console.error('Error fetching files:', error);
            throw error;
        }
    }

    async function getFileContenu(diskPath, filePath){

            try {
            const response = await axios.get(`${import.meta.env.VITE_BACK_URL}/disk/getFileContenu`, {
                headers: {
                    Authorization: `Bearer ${localStorage.getItem('token')}`
                },
             params: {diskPath, filePath}
            });
            if (response.status !== 200) {
                throw new Error('Failed to fetch files');
            }
            return response.data;
        } catch (error) {
            console.error('Error fetching files:', error);
            throw error;
        }

    }

    async function getMediaFile(diskPath, filePath) {
        try {
            const response = await axios.get(`${import.meta.env.VITE_BACK_URL}/disk/streamFile`, {
                headers: {
                    Authorization: `Bearer ${localStorage.getItem('token')}`
                },
                params: { diskPath, filePath },
                responseType: 'blob' 
            });

            return response.data;
        } catch (error) {
            console.error('Erreur lors du téléchargement du média:', error);
            throw error;
        }
    }

    async function getThumbnail(diskPath, filePath, preview = false, signal) {
            const response = await axios.get(`${import.meta.env.VITE_BACK_URL}/disk/thumbnail`, {
                headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
                params: { diskPath, filePath, preview: preview ? '1' : '0' },
                responseType: 'blob',
                signal,
            });
            return response.data;
        }

    async function getMediaUrl(diskPath, filePath) {
            const { data } = await axios.post(`${import.meta.env.VITE_BACK_URL}/disk/mediaTicket`,
                { diskPath, filePath },
                { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
            return `${import.meta.env.VITE_BACK_URL}/disk/media?ticket=${encodeURIComponent(data.ticket)}`;
    }

    async function downloadFolderAsZip(selectionedDisk, filePath){
         if (!filePath.startsWith('/')) {
                filePath = '/' + filePath;
            }
        if(!selectionedDisk || !filePath){
            console.error('Erreur dans le chemin disk et file')
            throw new Error('Erreur dans le chemin disk et file')
        }

        try{
            const response = await axios.get(`${import.meta.env.VITE_BACK_URL}/disk/downloadFolderAsZip`, {
                headers: {
                    Authorization: `Bearer ${localStorage.getItem('token')}`
                },
                params: {
                    diskPath: selectionedDisk,
                    folderPath: filePath
                },
                responseType: 'blob'
        })
        return response.data;
        }
        catch(error){
                if (error.response && error.response.data instanceof Blob) {
        const reader = new FileReader();
        reader.onload = () => console.error("Erreur Backend détaillée:", JSON.parse(reader.result));
        reader.readAsText(error.response.data);
        }

            console.error('Erreur dans la récupération du fichier')
            throw new Error('Erreur dans la récupération du fichier')
        }

    }

    const uploadHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` });
    const uploadParams = (diskPath, filePath) => ({ diskPath, filePath });

    async function startUpload(diskPath, filePath, file) {
        const { data } = await axios.post(`${import.meta.env.VITE_BACK_URL}/disk/uploads`,
            { diskPath, filePath, name: file.name, size: file.size }, { headers: uploadHeaders() });
        return data;
    }

    async function getUpload(diskPath, filePath, id) {
        const { data } = await axios.get(`${import.meta.env.VITE_BACK_URL}/disk/uploads/${id}`, {
            headers: uploadHeaders(), params: uploadParams(diskPath, filePath),
        });
        return data;
    }

    async function uploadChunk(diskPath, filePath, id, offset, chunk, onProgress) {
        const formData = new FormData();
        formData.append('file', chunk, 'chunk');
        const { data } = await axios.post(`${import.meta.env.VITE_BACK_URL}/disk/uploads/${id}/chunk`, formData, {
            headers: uploadHeaders(), params: { ...uploadParams(diskPath, filePath), offset },
            onUploadProgress: onProgress,
        });
        return data;
    }

    async function completeUpload(diskPath, filePath, id) {
        const { data } = await axios.post(`${import.meta.env.VITE_BACK_URL}/disk/uploads/${id}/complete`, null, {
            headers: uploadHeaders(), params: uploadParams(diskPath, filePath),
        });
        return data;
    }

    return { fetchDiskUtile, getFiles, getFileContenu, getMediaFile, getThumbnail, getMediaUrl,
        downloadFolderAsZip, startUpload, getUpload, uploadChunk, completeUpload };

})
