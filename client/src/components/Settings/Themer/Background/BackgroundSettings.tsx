import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { State } from '../../../../store/reducers';
import { actionCreators } from '../../../../store';

// UI
import { Button, InputGroup, SettingsHeadline } from '../../../UI';

// i18n
import { useT } from '../../../../i18n';

// Other
import { useBackground } from '../../../../utility/wallpaper';
import { WallpaperStatus } from '../../../../interfaces';
import classes from './BackgroundSettings.module.css';

const MAX_BYTES = 10 * 1024 * 1024;

/**
 * Wallpaper switch + local upload. The image stays at the historical fixed
 * path /uploads/wallpaper.png; the backend serves actual PNG/JPEG/WebP magic
 * with the matching Content-Type. Theme colours are never touched here.
 */
export const BackgroundSettings = (): JSX.Element => {
  const t = useT();
  const dispatch = useDispatch();
  const { background, setBackground } = useBackground();
  const { isAuthenticated } = useSelector((state: State) => state.auth);

  const [status, setStatus] = useState<WallpaperStatus | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [imageBroken, setImageBroken] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    dispatch<any>(actionCreators.getWallpaperStatus())
      .then((data: WallpaperStatus) => {
        if (alive) {
          setStatus(data);
          setImageBroken(false);
        }
      })
      .catch(() => {
        if (alive) setStatus({ exists: false, url: '/uploads/wallpaper.png' });
      });
    return () => {
      alive = false;
    };
  }, [dispatch]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const clearSelected = () => {
    setFile(null);
    setPreview('');
    if (fileInput.current) fileInput.current.value = '';
  };

  const selectFile = (e: ChangeEvent<HTMLInputElement>) => {
    setError('');
    setSuccess('');
    const selected = e.target.files && e.target.files[0];
    if (!selected) return;
    if (selected.size > MAX_BYTES) {
      setError(t('theme.wallpaperTooLarge'));
      clearSelected();
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(selected.type)) {
      setError(t('theme.wallpaperInvalid'));
      clearSelected();
      return;
    }
    if (preview) URL.revokeObjectURL(preview);
    setFile(selected);
    setImageBroken(false);
    setPreview(URL.createObjectURL(selected));
  };

  const upload = async () => {
    if (!file || busy) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const data = await dispatch<any>(actionCreators.uploadWallpaper(file));
      setStatus(data);
      setImageBroken(false);
      clearSelected();
      setBackground(true);
      setSuccess(t('theme.wallpaperUploaded'));
    } catch (err: any) {
      const code = err?.response?.data?.code;
      if (code === 'TOO_LARGE') setError(t('theme.wallpaperTooLarge'));
      else if (code === 'UNSUPPORTED_IMAGE' || code === 'INVALID_IMAGE') setError(t('theme.wallpaperInvalid'));
      else setError(t('theme.wallpaperError'));
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (busy || !status?.exists) return;
    if (!window.confirm(t('theme.wallpaperResetConfirm'))) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const data = await dispatch<any>(actionCreators.resetWallpaper());
      setStatus(data);
      setImageBroken(false);
      setBackground(true);
      setSuccess(t('theme.wallpaperResetDone'));
    } catch (err) {
      setError(t('theme.wallpaperError'));
    } finally {
      setBusy(false);
    }
  };

  const currentSource = imageBroken
    ? ''
    : preview || (status?.exists ? `${status.url}?v=${status.version || 0}` : '');

  return (
    <div>
      <SettingsHeadline text={t('theme.wallpaper')} />
      <InputGroup>
        <label htmlFor="wallpaper">{t('theme.wallpaper')}</label>
        <select
          id="wallpaper"
          name="wallpaper"
          value={background ? 1 : 0}
          onChange={(e) => setBackground(e.target.value === '1')}
        >
          <option value={1}>{t('theme.backgroundOn')}</option>
          <option value={0}>{t('theme.backgroundOff')}</option>
        </select>
        <span>{t('theme.wallpaperHint')}</span>
      </InputGroup>

      <div className={classes.WallpaperPanel}>
        <div className={classes.WallpaperPreview}>
          {currentSource ? (
            <img
              src={currentSource}
              alt={t('theme.wallpaperPreview')}
              onError={() => setImageBroken(true)}
            />
          ) : (
            <div className={classes.WallpaperDefault}>{t('theme.wallpaperDefault')}</div>
          )}
        </div>

        {!isAuthenticated ? (
          <p className={classes.WallpaperHint}>{t('theme.wallpaperLoginRequired')}</p>
        ) : (
          <>
            <div className={classes.WallpaperActions}>
              <input
                ref={fileInput}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={selectFile}
                disabled={busy}
                aria-label={t('theme.wallpaperChoose')}
              />
              <Button
                type="button"
                click={upload}
                disabled={!file || busy}
                ariaLabel={t('theme.wallpaperUpload')}
              >
                {busy
                  ? t('theme.wallpaperUploading')
                  : status?.exists
                  ? t('theme.wallpaperReplace')
                  : t('theme.wallpaperUpload')}
              </Button>
              {file && (
                <Button type="button" click={clearSelected} disabled={busy}>
                  {t('theme.wallpaperCancel')}
                </Button>
              )}
              {status?.exists && (
                <Button type="button" click={reset} disabled={busy}>
                  {t('theme.wallpaperReset')}
                </Button>
              )}
            </div>
            {file && <p className={classes.WallpaperHint}>{t('theme.wallpaperConfirm')}</p>}
            {error && <p role="alert" className={classes.WallpaperError}>{error}</p>}
            {success && <p role="status" className={classes.WallpaperSuccess}>{success}</p>}
          </>
        )}
      </div>
    </div>
  );
};
