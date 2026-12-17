import {
  useState,
  ChangeEvent,
  useEffect,
  useRef,
  FormEvent,
} from 'react';

// Redux
import { useDispatch, useSelector } from 'react-redux';
import { State } from '../../../store/reducers';
import { bindActionCreators } from 'redux';
import { actionCreators } from '../../../store';

// Typescript
import { Bookmark, Category, NewBookmark } from '../../../interfaces';

// UI
import { ModalForm, InputGroup, Button } from '../../UI';

// CSS
import classes from './Form.module.css';

// Utils
import {
  iconSource,
  inputHandler,
  isAutoIcon,
  isImage,
  newBookmarkTemplate,
} from '../../../utility';

// i18n
import { useT } from '../../../i18n';

// Maps a validated form field to the key used in the "field cannot be empty"
// message, so the label is localised while English stays verbatim ("name").
const FIELD_KEYS: Record<string, string> = {
  name: 'error.fieldName',
  url: 'error.fieldUrl',
  icon: 'error.fieldIcon',
};

type IconPhase = 'idle' | 'loading' | 'success' | 'error' | 'manual';

interface Props {
  modalHandler: () => void;
  bookmark?: Bookmark;
}

export const BookmarksForm = ({
  bookmark,
  modalHandler,
}: Props): JSX.Element => {
  const t = useT();

  const { categories } = useSelector((state: State) => state.bookmarks);

  const dispatch = useDispatch();
  const {
    addBookmark,
    updateBookmark,
    createNotification,
  } = bindActionCreators(actionCreators, dispatch);

  const [useCustomIcon, toggleUseCustomIcon] = useState<boolean>(false);
  const [customIcon, setCustomIcon] = useState<File | null>(null);

  const [formData, setFormData] = useState<NewBookmark>(newBookmarkTemplate);
  const [iconPhase, setIconPhase] = useState<IconPhase>('idle');
  const [iconErrorKey, setIconErrorKey] = useState<string>('');
  const [previewBroken, setPreviewBroken] = useState<boolean>(false);
  const [iconUrl, setIconUrl] = useState<string>('');
  const requestSeq = useRef<number>(0);
  const lastAutoUrl = useRef<string>('');
  const autoTimer = useRef<number | null>(null);

  const iconSourceValue =
    formData.icon && isImage(formData.icon) && !previewBroken
      ? iconSource(formData.icon)
      : '';
  const isAuto = isAutoIcon(formData.icon);
  const isManual = Boolean(formData.icon) && !isAuto;
  const staleAutoIcon = Boolean(
    bookmark && isAuto && iconUrl !== '' && iconUrl !== formData.url.trim()
  );

  const clearAutoTimer = () => {
    if (autoTimer.current !== null) {
      window.clearTimeout(autoTimer.current);
      autoTimer.current = null;
    }
  };

  const resetFaviconState = () => {
    requestSeq.current += 1;
    clearAutoTimer();
    lastAutoUrl.current = '';
    setIconPhase('idle');
    setIconErrorKey('');
    setPreviewBroken(false);
    setIconUrl('');
  };

  // Load bookmark data if provided for editing
  useEffect(() => {
    if (bookmark) {
      setFormData({ ...bookmark });
    } else {
      setFormData(newBookmarkTemplate);
    }
    setCustomIcon(null);
    resetFaviconState();
    setIconUrl(bookmark?.url || '');
    // resetFaviconState is intentionally referenced by identity-free helpers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookmark]);

  useEffect(() => {
    setPreviewBroken(false);
  }, [formData.icon]);

  useEffect(() => {
    return () => {
      clearAutoTimer();
      requestSeq.current += 1;
    };
  }, []);

  const inputChangeHandler = (
    e: ChangeEvent<HTMLInputElement | HTMLSelectElement>,
    options?: { isNumber?: boolean; isBool?: boolean }
  ) => {
    inputHandler<NewBookmark>({
      e,
      options,
      setStateHandler: setFormData,
      state: formData,
    });
  };

  const iconChangeHandler = (e: ChangeEvent<HTMLInputElement>) => {
    requestSeq.current += 1;
    clearAutoTimer();
    setIconPhase(e.target.value.trim() ? 'manual' : 'idle');
    setIconErrorKey('');
    inputChangeHandler(e);
  };

  const fileChangeHandler = (e: ChangeEvent<HTMLInputElement>): void => {
    requestSeq.current += 1;
    clearAutoTimer();
    setIconPhase('manual');
    setIconErrorKey('');
    if (e.target.files) {
      setCustomIcon(e.target.files[0]);
    }
  };

  const errorKeyFor = (err: any): string => {
    const code = err?.response?.data?.code;
    if (err?.response?.status === 401) return 'bookmarks.faviconErrorAuth';
    if (err?.response?.status === 429) return 'bookmarks.faviconErrorRate';
    if (code === 'ICON_NOT_FOUND' || err?.response?.status === 404) {
      return 'bookmarks.faviconNotFound';
    }
    return 'bookmarks.faviconError';
  };

  const fetchFaviconPreview = async (rawUrl: string) => {
    const url = rawUrl.trim();
    if (!url || customIcon || useCustomIcon) return;
    if (iconPhase === 'loading') return;
    lastAutoUrl.current = url;
    const seq = ++requestSeq.current;
    setIconPhase('loading');
    setIconErrorKey('');
    try {
      const data = await dispatch<any>(actionCreators.resolveFavicon(url));
      if (seq !== requestSeq.current) return;
      setFormData((prev) => ({ ...prev, icon: data.icon }));
      setPreviewBroken(false);
      setIconUrl(url);
      setIconPhase('success');
    } catch (err) {
      if (seq !== requestSeq.current) return;
      setIconPhase('error');
      setIconErrorKey(errorKeyFor(err));
    }
  };

  const refreshExistingIcon = async (force = false): Promise<void> => {
    if (!bookmark) return;
    const seq = ++requestSeq.current;
    setIconPhase('loading');
    setIconErrorKey('');
    try {
      const data = await dispatch<any>(
        actionCreators.refreshBookmarkFavicon(bookmark.id, force)
      );
      if (seq !== requestSeq.current) return;
      setFormData((prev) => ({ ...prev, icon: data.data.icon }));
      setPreviewBroken(false);
      setIconUrl(bookmark.url);
      setIconPhase('success');
    } catch (err: any) {
      if (seq !== requestSeq.current) return;
      const code = err?.response?.data?.code;
      if (code === 'ICON_MANUAL_PROTECTED' && !force) {
        const proceed = window.confirm(t('bookmarks.faviconManualProtected'));
        if (proceed) {
          await refreshExistingIcon(true);
          return;
        }
        setIconPhase('manual');
        setIconErrorKey('');
        return;
      }
      setIconPhase('error');
      setIconErrorKey(errorKeyFor(err));
    }
  };

  const handleFaviconAction = async () => {
    if (iconPhase === 'loading' || customIcon) return;
    const url = formData.url.trim();
    if (!url) {
      createNotification({
        title: t('notify.error'),
        message: t('error.fieldEmpty', { field: t('error.fieldUrl') }),
      });
      return;
    }

    if (bookmark && url === bookmark.url.trim()) {
      await refreshExistingIcon(false);
      return;
    }

    if (isManual) {
      const proceed = window.confirm(t('bookmarks.faviconManualProtected'));
      if (!proceed) return;
    }
    await fetchFaviconPreview(url);
  };

  // Auto-fetch only for an empty icon and a new/changed URL. Manual icons and
  // existing auto icons are never auto-fetched on render.
  useEffect(() => {
    if (customIcon || useCustomIcon || isManual || iconPhase === 'loading') return;
    const url = formData.url.trim();
    if (!formData.icon && url && lastAutoUrl.current !== url) {
      clearAutoTimer();
      autoTimer.current = window.setTimeout(() => {
        if (lastAutoUrl.current !== url) fetchFaviconPreview(url);
      }, 600);
    }
    return clearAutoTimer;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.url, formData.icon, customIcon, useCustomIcon, isManual]);

  // Bookmarks form handler — deliberately synchronous: favicon network work
  // never blocks or delays saving the bookmark.
  const formSubmitHandler = (e: FormEvent): void => {
    e.preventDefault();

    for (let field of ['name', 'url', 'icon'] as const) {
      if (/^ +$/.test(formData[field])) {
        createNotification({
          title: t('notify.error'),
          message: t('error.fieldEmpty', { field: t(FIELD_KEYS[field]) }),
        });

        return;
      }
    }

    const createFormData = (): FormData => {
      const data = new FormData();
      if (customIcon) {
        data.append('icon', customIcon);
      }
      data.append('name', formData.name);
      data.append('url', formData.url);
      data.append('categoryId', `${formData.categoryId}`);
      data.append('isPublic', `${formData.isPublic ? 1 : 0}`);

      return data;
    };

    const checkCategory = (): boolean => {
      if (formData.categoryId < 0) {
        createNotification({
          title: t('notify.error'),
          message: t('error.selectCategory'),
        });

        return false;
      }

      return true;
    };

    if (!bookmark) {
      // add new bookmark
      if (!checkCategory()) return;

      if (customIcon) {
        const data = createFormData();
        addBookmark(data);
      } else {
        addBookmark(formData);
      }

      resetFaviconState();
      setFormData({
        ...newBookmarkTemplate,
        categoryId: formData.categoryId,
        isPublic: formData.isPublic,
      });
    } else {
      // update
      if (!checkCategory()) return;

      if (customIcon) {
        const data = createFormData();
        updateBookmark(bookmark.id, data, {
          prev: bookmark.categoryId,
          curr: formData.categoryId,
        });
      } else {
        updateBookmark(bookmark.id, formData, {
          prev: bookmark.categoryId,
          curr: formData.categoryId,
        });
      }

      resetFaviconState();
      modalHandler();
    }

    setFormData({ ...newBookmarkTemplate, categoryId: formData.categoryId });
    setCustomIcon(null);
  };

  return (
    <ModalForm modalHandler={modalHandler} formHandler={formSubmitHandler}>
      {/* NAME */}
      <InputGroup>
        <label htmlFor="name">{t('bookmarks.bookmarkName')}</label>
        <input
          type="text"
          name="name"
          id="name"
          placeholder="Reddit"
          required
          value={formData.name}
          onChange={(e) => inputChangeHandler(e)}
        />
      </InputGroup>

      {/* URL */}
      <InputGroup>
        <label htmlFor="url">{t('bookmarks.bookmarkUrl')}</label>
        <input
          type="text"
          name="url"
          id="url"
          placeholder="reddit.com"
          required
          value={formData.url}
          onChange={(e) => inputChangeHandler(e)}
          onBlur={() => {
            if (!customIcon && !isManual && !formData.icon) {
              fetchFaviconPreview(formData.url);
            }
          }}
        />
      </InputGroup>

      {/* CATEGORY */}
      <InputGroup>
        <label htmlFor="categoryId">{t('bookmarks.bookmarkCategory')}</label>
        <select
          name="categoryId"
          id="categoryId"
          required
          onChange={(e) => inputChangeHandler(e, { isNumber: true })}
          value={formData.categoryId}
        >
          <option value={-1}>{t('ui.selectCategory')}</option>
          {categories.map((category: Category): JSX.Element => {
            return (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            );
          })}
        </select>
      </InputGroup>

      {/* ICON */}
      {!useCustomIcon ? (
        // mdi
        <InputGroup>
          <label htmlFor="icon">{t('bookmarks.bookmarkIconOptional')}</label>
          <input
            type="text"
            name="icon"
            id="icon"
            placeholder="book-open-outline"
            value={formData.icon}
            onChange={iconChangeHandler}
          />
          <span>
            {t('ui.iconHint')}
            <a href="https://materialdesignicons.com/" target="blank">
              {' '}
              {t('ui.clickForReference')}
            </a>
          </span>
          {staleAutoIcon && (
            <span className={classes.FaviconWarning}>
              {t('bookmarks.faviconStaleWarning')}
            </span>
          )}
          <div className={classes.FaviconRow}>
            {iconSourceValue && (
              <img
                src={iconSourceValue}
                alt={t('bookmarks.faviconPreviewAlt')}
                className={classes.FaviconPreview}
                onError={() => setPreviewBroken(true)}
              />
            )}
            <Button
              type="button"
              click={handleFaviconAction}
              disabled={iconPhase === 'loading'}
            >
              {iconPhase === 'loading'
                ? t('bookmarks.faviconFetchingButton')
                : isAuto
                ? t('bookmarks.faviconRefetch')
                : t('bookmarks.faviconFetch')}
            </Button>
            {iconPhase === 'loading' && (
              <span role="status" aria-live="polite">
                {t('bookmarks.faviconFetching')}
              </span>
            )}
            {iconPhase === 'error' && (
              <span role="alert" className={classes.FaviconError}>
                {t(iconErrorKey || 'bookmarks.faviconError')}
              </span>
            )}
            {isAuto && iconPhase !== 'error' && (
              <span className={classes.FaviconBadge}>
                {t('bookmarks.faviconAutoBadge')}
              </span>
            )}
            {isManual && (
              <span className={classes.FaviconBadge}>
                {t('bookmarks.faviconManualBadge')}
              </span>
            )}
          </div>
          <span
            onClick={() => toggleUseCustomIcon(!useCustomIcon)}
            className={classes.Switch}
          >
            {t('ui.switchToCustomIcon')}
          </span>
        </InputGroup>
      ) : (
        // custom
        <InputGroup>
          <label htmlFor="icon">{t('bookmarks.bookmarkIconOptional')}</label>
          <input
            type="file"
            name="icon"
            id="icon"
            onChange={(e) => fileChangeHandler(e)}
            accept=".jpg,.jpeg,.png,.svg,.ico"
          />
          <span
            onClick={() => {
              setCustomIcon(null);
              toggleUseCustomIcon(!useCustomIcon);
            }}
            className={classes.Switch}
          >
            {t('ui.switchToMdi')}
          </span>
        </InputGroup>
      )}

      {/* VISIBILTY */}
      <InputGroup>
        <label htmlFor="isPublic">{t('bookmarks.bookmarkVisibility')}</label>
        <select
          id="isPublic"
          name="isPublic"
          value={formData.isPublic ? 1 : 0}
          onChange={(e) => inputChangeHandler(e, { isBool: true })}
        >
          <option value={1}>{t('ui.visibleOption')}</option>
          <option value={0}>{t('ui.hiddenOption')}</option>
        </select>
      </InputGroup>

      <Button>
        {bookmark
          ? t('bookmarks.updateBookmark')
          : t('bookmarks.addNewBookmark')}
      </Button>
    </ModalForm>
  );
};
