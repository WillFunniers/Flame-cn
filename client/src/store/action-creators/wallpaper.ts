import axios from 'axios';
import { Dispatch } from 'redux';
import { applyAuth } from '../../utility';
import { ApiResponse, WallpaperStatus } from '../../interfaces';

export const getWallpaperStatus =
  () =>
  async (): Promise<WallpaperStatus> => {
    const res = await axios.get<ApiResponse<WallpaperStatus>>('/api/wallpaper', {
      timeout: 10000,
    });
    return res.data.data;
  };

export const uploadWallpaper =
  (file: File) =>
  async (): Promise<WallpaperStatus> => {
    const body = new FormData();
    body.append('wallpaper', file);
    const res = await axios.post<ApiResponse<WallpaperStatus>>('/api/wallpaper', body, {
      headers: applyAuth(),
      timeout: 30000,
    });
    return res.data.data;
  };

export const resetWallpaper =
  () =>
  async (): Promise<WallpaperStatus> => {
    const res = await axios.delete<ApiResponse<WallpaperStatus>>('/api/wallpaper', {
      headers: applyAuth(),
      timeout: 10000,
    });
    return res.data.data;
  };
