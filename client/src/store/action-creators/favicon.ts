import axios from 'axios';
import { Dispatch } from 'redux';
import { applyAuth } from '../../utility';
import { ActionType } from '../action-types';
import {
  ApiResponse,
  FaviconRefreshResponse,
  FaviconResolveData,
} from '../../interfaces';

/** Resolve + cache a favicon for the form preview. Does not write a bookmark. */
export const resolveFavicon =
  (url: string) =>
  async (_dispatch: Dispatch<any>): Promise<FaviconResolveData> => {
    const res = await axios.post<ApiResponse<FaviconResolveData>>(
      '/api/favicons/resolve',
      { url },
      { headers: applyAuth(), timeout: 15000 }
    );
    return res.data.data;
  };

/**
 * Refresh an existing bookmark icon on the server. The server uses only the
 * stored bookmark URL; force is never inferred by this action.
 */
export const refreshBookmarkFavicon =
  (bookmarkId: number, force = false) =>
  async (dispatch: Dispatch<any>): Promise<FaviconRefreshResponse> => {
    const res = await axios.post<FaviconRefreshResponse>(
      `/api/bookmarks/${bookmarkId}/favicon/refresh`,
      { force },
      { headers: applyAuth(), timeout: 15000 }
    );
    dispatch({
      type: ActionType.updateBookmark,
      payload: res.data.data,
    });
    return res.data;
  };
