import { Bookmark } from './Bookmark';

export interface FaviconResolveData {
  icon: string;
  format: 'png' | 'ico' | 'jpg';
  bytes: number;
  width: number;
  height: number;
  cached: boolean;
}

export interface FaviconRefreshMeta {
  icon: string;
  previousIcon: string;
  changed: boolean;
  format: 'png' | 'ico' | 'jpg';
  bytes: number;
  width: number;
  height: number;
  cached: boolean;
}

export interface FaviconRefreshResponse {
  success: boolean;
  data: Bookmark;
  meta: FaviconRefreshMeta;
}
