export interface WallpaperStatus {
  exists: boolean;
  url: string;
  format?: 'png' | 'jpg' | 'webp';
  mime?: string;
  bytes?: number;
  width?: number;
  height?: number;
  version?: number;
}
