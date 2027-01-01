'use client';

import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import Cropper, { Area } from 'react-easy-crop';
import { useTranslations } from 'next-intl';

import postAPI from '@/lib/api/postAPI';
import { useAuth } from '@/components/AuthProvider';
import { useOverlay } from '@/components/RootProvider';
import { PrivacyLevel } from '@/types';

import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { Chips } from 'primereact/chips';
import { Galleria } from 'primereact/galleria';
import LocationIQAutoComplete from './LocationIQAutoComplete';

interface SelectedPlace {
  placeName: string;
  coordinates: [number, number]; // [lng, lat]
  fullAddress: string;
}

interface EditPostDialogProps {
  visible: boolean;
  onHide: () => void;
  postId: string;
}

type Step = 2 | 3;
type AspectKey = 'square' | 'portrait' | 'landscape';

const ASPECTS: Record<AspectKey, number> = {
  square: 1 / 1,
  portrait: 4 / 5,
  landscape: 16 / 9,
};

const MAX_TARGET_BYTES = 50 * 1024 * 1024;
const MAX_DIMENSION = 4000;

/** ------------ Image helpers ------------ */
function createImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.crossOrigin = 'anonymous';
    img.src = url;
  });
}

async function getCroppedPreviewDataUrl(imageSrc: string, cropPixels: Area, quality = 0.92): Promise<string> {
  const image = await createImage(imageSrc);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(cropPixels.width));
  canvas.height = Math.max(1, Math.round(cropPixels.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return imageSrc;

  ctx.drawImage(
    image,
    cropPixels.x,
    cropPixels.y,
    cropPixels.width,
    cropPixels.height,
    0,
    0,
    canvas.width,
    canvas.height
  );

  return canvas.toDataURL('image/jpeg', quality);
}

async function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    return await createImage(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function compressIfNeeded(file: File): Promise<File> {
  if (file.size <= MAX_TARGET_BYTES) return file;

  try {
    const img = await loadImage(file);
    const scaleBySize = Math.sqrt(MAX_TARGET_BYTES / file.size);
    const scaleByDim = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
    const scale = Math.min(scaleBySize, scaleByDim, 1);

    if (!isFinite(scale) || scale >= 1) return file;

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    return await new Promise<File>((resolve) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) return resolve(file);
          resolve(
            new File([blob], file.name.replace(/\.[^/.]+$/, '_scaled.jpg'), {
              type: blob.type || 'image/jpeg',
            })
          );
        },
        'image/jpeg',
        0.9
      );
    });
  } catch {
    return file;
  }
}

async function processFiles(files: FileList | File[]): Promise<File[]> {
  const arr = Array.from(files).filter((f) => f.type.startsWith('image/'));
  const processed: File[] = [];
  for (const f of arr) processed.push(await compressIfNeeded(f));
  return processed;
}

async function urlToFile(url: string, filename: string): Promise<File> {
  const response = await fetch(url);
  const blob = await response.blob();
  return new File([blob], filename, { type: blob.type || 'image/jpeg' });
}

/** ------------ Component ------------ */
const EditPostDialog: React.FC<EditPostDialogProps> = ({ visible, onHide, postId }) => {
  const { requireAuth } = useAuth();
  const { showToast } = useOverlay();
  const t = useTranslations('PostDialog');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [step, setStep] = useState<Step>(3);

  const [existingMedia, setExistingMedia] = useState<File[]>([]);
  const [existingMediaUrls, setExistingMediaUrls] = useState<string[]>([]);
  const [newMedia, setNewMedia] = useState<File[]>([]);
  const [newMediaPreviewUrls, setNewMediaPreviewUrls] = useState<string[]>([]);
  const [allMedia, setAllMedia] = useState<File[]>([]);
  const [allMediaPreviewUrls, setAllMediaPreviewUrls] = useState<string[]>([]);
  const [mediaIsExisting, setMediaIsExisting] = useState<boolean[]>([]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [aspectKey, setAspectKey] = useState<AspectKey>('square');
  const [crop, setCrop] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);

  const [cropPixelsByIndex, setCropPixelsByIndex] = useState<Record<number, Area>>({});
  const [croppedPreviewByIndex, setCroppedPreviewByIndex] = useState<Record<number, string>>({});

  const [caption, setCaption] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [privacyLevel, setPrivacyLevel] = useState<PrivacyLevel>(PrivacyLevel.Public);
  const [selectedPlace, setSelectedPlace] = useState<SelectedPlace | null>(null);

  const [uploading, setUploading] = useState(false);
  const [lightboxActive, setLightboxActive] = useState(false);
  const [lightboxActiveIndex, setLightboxActiveIndex] = useState(0);

  const privacyOptions = useMemo(
    () => [
      { value: PrivacyLevel.Public, icon: 'pi pi-globe', label: t('Public'), description: t('PublicDescription') },
      { value: PrivacyLevel.Followers, icon: 'pi pi-users', label: t('Followers'), description: t('FollowersDescription') },
      { value: PrivacyLevel.Private, icon: 'pi pi-lock', label: t('Private'), description: t('PrivateDescription') },
    ],
    [t]
  );

  // Load post data
  useEffect(() => {
    if (!visible || !postId) return;

    const loadPost = async () => {
      setLoading(true);
      setError(null);
      setFormError(null);
      try {
        const post = await postAPI.getById(postId);

        const mediaUrls = post.medias?.map((m) => m.url) || [];
        const files: File[] = await Promise.all(
          mediaUrls.map((url, idx) => urlToFile(url, `image_${idx}.jpg`))
        );

        setExistingMedia(files);
        setExistingMediaUrls(mediaUrls);
        setAllMedia(files);
        setAllMediaPreviewUrls(mediaUrls);
        setMediaIsExisting(mediaUrls.map(() => true));

        setCaption(post.caption || '');
        setTags(post.tags?.map((tg) => tg.name) || []);
        setPrivacyLevel(post.privacyLevel ?? PrivacyLevel.Public);

        if (post.location) {
          setSelectedPlace({
            placeName: post.location.name || '',
            coordinates: [post.location.longitude || 0, post.location.latitude || 0],
            fullAddress: post.location.fullAddress || '',
          });
        } else {
          setSelectedPlace(null);
        }

        setLoading(false);
      } catch (e: any) {
        setError(e?.error || e?.message || t('LoadFailed'));
        setLoading(false);
      }
    };

    loadPost();
  }, [visible, postId, t]);

  useEffect(() => {
    const urls = newMedia.map((file) => URL.createObjectURL(file));
    setNewMediaPreviewUrls(urls);
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [newMedia]);

  useEffect(() => {
    const combined = [...existingMedia, ...newMedia];
    const combinedUrls = [...existingMediaUrls, ...newMediaPreviewUrls];
    const combinedIsExisting = [...existingMediaUrls.map(() => true), ...newMedia.map(() => false)];

    setAllMedia(combined);
    setAllMediaPreviewUrls(combinedUrls);
    setMediaIsExisting(combinedIsExisting);
  }, [existingMedia, existingMediaUrls, newMedia, newMediaPreviewUrls]);

  const resetAll = useCallback(() => {
    setStep(3);
    setExistingMedia([]);
    setExistingMediaUrls([]);
    setNewMedia([]);
    setNewMediaPreviewUrls([]);
    setAllMedia([]);
    setAllMediaPreviewUrls([]);
    setMediaIsExisting([]);
    setActiveIndex(0);
    setAspectKey('square');
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setCropPixelsByIndex({});
    setCroppedPreviewByIndex({});
    setCaption('');
    setTags([]);
    setPrivacyLevel(PrivacyLevel.Public);
    setSelectedPlace(null);
    setLightboxActive(false);
    setLightboxActiveIndex(0);
    setLoading(false);
    setError(null);
    setFormError(null);
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, []);

  const handleClose = () => {
    resetAll();
    onHide();
  };

  const triggerFilePicker = () => fileInputRef.current?.click();

  const onFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    const raw = Array.from(files);
    if (raw.some((f) => !f.type.startsWith('image/'))) {
      setFormError(t('ValidationImageOnly'));
    } else {
      setFormError(null);
    }

    const processed = await processFiles(raw);
    if (processed.length === 0) return;

    setNewMedia((prev) => [...prev, ...processed]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeMediaAt = (idx: number) => {
    const isExisting = mediaIsExisting[idx];

    if (isExisting) {
      setExistingMedia((prev) => prev.filter((_, i) => i !== idx));
      setExistingMediaUrls((prev) => prev.filter((_, i) => i !== idx));
    } else {
      const newIdx = idx - existingMedia.length;
      setNewMedia((prev) => prev.filter((_, i) => i !== newIdx));
    }

    setCropPixelsByIndex((prev) => {
      const next: Record<number, Area> = {};
      Object.entries(prev).forEach(([k, v]) => {
        const ki = Number(k);
        if (ki < idx) next[ki] = v;
        else if (ki > idx) next[ki - 1] = v;
      });
      return next;
    });
    setCroppedPreviewByIndex((prev) => {
      const next: Record<number, string> = {};
      Object.entries(prev).forEach(([k, v]) => {
        const ki = Number(k);
        if (ki < idx) next[ki] = v;
        else if (ki > idx) next[ki - 1] = v;
      });
      return next;
    });

    setActiveIndex((cur) => {
      const nextCount = allMedia.length - 1;
      if (nextCount <= 0) return 0;
      return Math.min(cur, nextCount - 1);
    });
  };

  const onCropComplete = useCallback(
    (_area: Area, areaPixels: Area) => {
      setCropPixelsByIndex((prev) => ({ ...prev, [activeIndex]: areaPixels }));
    },
    [activeIndex]
  );

  const applyCropForCurrent = useCallback(async () => {
    const src = allMediaPreviewUrls[activeIndex];
    const pixels = cropPixelsByIndex[activeIndex];
    if (!src || !pixels) return;
    const dataUrl = await getCroppedPreviewDataUrl(src, pixels);
    setCroppedPreviewByIndex((prev) => ({ ...prev, [activeIndex]: dataUrl }));
  }, [activeIndex, cropPixelsByIndex, allMediaPreviewUrls]);

  const displayUrls = useMemo(() => {
    return allMedia.map((_, idx) => croppedPreviewByIndex[idx] || allMediaPreviewUrls[idx] || '');
  }, [allMedia, allMediaPreviewUrls, croppedPreviewByIndex]);

  const openLightboxOriginal = (idx: number) => {
    setLightboxActiveIndex(idx);
    setLightboxActive(true);
  };

  const updatePostSafe = async () => {
    if (!requireAuth()) {
      showToast({ severity: 'warn', summary: t('ErrorTitle'), detail: t('AuthRequired') });
      return;
    }
    if (uploading) return;

    const cleanedTags = (tags || []).map((tg) => tg.trim()).filter(Boolean);
    const trimmedCaption = caption.trim();

    if (!trimmedCaption && cleanedTags.length === 0 && allMedia.length === 0) {
      setFormError(t('ValidationEditEmpty'));
      return;
    }

    try {
      setUploading(true);
      setFormError(null);

      await postAPI.update(postId, { caption: trimmedCaption || null });

      if (newMedia.length > 0) {
        await postAPI.uploadMedia(postId, newMedia);
      }

      showToast({
        severity: 'success',
        summary: t('SuccessTitle'),
        detail: t('UpdateSuccess'),
      });
      handleClose();
      window.location.reload();
    } catch (e: any) {
      const msg = e?.error || e?.message || t('UpdateError');
      setFormError(msg);
      showToast({ severity: 'error', summary: t('ErrorTitle'), detail: msg });
    } finally {
      setUploading(false);
    }
  };

  const lightboxItemTemplate = (item: { url?: string; name?: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={item.url || ''} alt={item.name || ''} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
  );

  const lightboxThumbnailTemplate = (item: { url?: string; name?: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={item.url || ''} alt={item.name || ''} style={{ width: '80px', height: '80px', objectFit: 'cover' }} />
  );

  const headerNode = (
    <div className="flex items-center justify-between w-full gap-3 pr-2">
      <div className="flex items-center gap-2.5 min-w-0">
        {step === 2 ? (
          <button
            type="button"
            className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: 'var(--text)' }}
            onClick={() => setStep(3)}
            aria-label={t('Back')}
            disabled={uploading}
          >
            <i className="pi pi-arrow-left text-sm" />
          </button>
        ) : (
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
            style={{ backgroundColor: 'var(--primary)' }}
          >
            <i className="pi pi-pencil text-sm" />
          </div>
        )}
        <div className="min-w-0">
          <h3 className="text-base font-semibold truncate" style={{ color: 'var(--text)' }}>
            {step === 2 ? t('StepCrop') : t('EditTitle')}
          </h3>
          <p className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
            {t('EditSubtitle')}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {step === 3 && (
          <Button
            label={uploading ? t('Saving') : t('Save')}
            icon={uploading ? 'pi pi-spin pi-spinner' : 'pi pi-check'}
            size="small"
            onClick={updatePostSafe}
            disabled={uploading}
          />
        )}
      </div>
    </div>
  );

  if (loading) {
    return (
      <Dialog
        visible={visible}
        onHide={handleClose}
        header={headerNode}
        modal
        style={{ width: '95vw', maxWidth: '960px', height: '80vh' }}
        className="rounded-2xl overflow-hidden shadow-2xl"
      >
        <div className="flex flex-col items-center justify-center h-64 gap-3" style={{ color: 'var(--text-secondary)' }}>
          <i className="pi pi-spin pi-spinner text-2xl" style={{ color: 'var(--primary)' }} />
          <div className="text-sm">{t('Loading')}</div>
        </div>
      </Dialog>
    );
  }

  if (error) {
    return (
      <Dialog
        visible={visible}
        onHide={handleClose}
        header={headerNode}
        modal
        style={{ width: '95vw', maxWidth: '480px' }}
        className="rounded-2xl overflow-hidden shadow-2xl"
      >
        <div className="space-y-4">
          <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-500 text-sm flex items-center gap-2">
            <i className="pi pi-exclamation-circle shrink-0" />
            <span>{error}</span>
          </div>
          <div className="flex justify-end">
            <Button label={t('Close')} onClick={handleClose} />
          </div>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      visible={visible}
      onHide={handleClose}
      header={headerNode}
      modal
      style={{ width: '95vw', maxWidth: '960px', height: '88vh', maxHeight: '800px' }}
      className="rounded-2xl overflow-hidden shadow-2xl"
      contentClassName="!p-0 flex flex-col overflow-hidden"
    >
      {uploading && (
        <div className="w-full h-1 relative overflow-hidden shrink-0" style={{ backgroundColor: 'var(--border)' }}>
          <div className="absolute top-0 left-0 h-full animate-pulse w-full" style={{ backgroundColor: 'var(--primary)' }} />
        </div>
      )}

      {formError && (
        <div className="mx-4 mt-3 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-500 text-sm flex items-center gap-2 shrink-0">
          <i className="pi pi-exclamation-circle shrink-0" />
          <span className="flex-1">{formError}</span>
          <button type="button" onClick={() => setFormError(null)} className="opacity-70 hover:opacity-100">
            <i className="pi pi-times text-xs" />
          </button>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={onFileSelect}
        className="hidden"
      />

      {/* Details step */}
      {step === 3 && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_360px] overflow-hidden">
          {/* Left preview */}
          <div className="bg-black flex flex-col items-center justify-center p-4 overflow-y-auto min-h-[260px]">
            <div className="w-full max-w-[500px]">
              {allMedia.length > 0 ? (
                <Galleria
                  value={allMedia.map((f, idx) => ({ url: displayUrls[idx], name: f.name }))}
                  numVisible={5}
                  circular
                  showItemNavigators={allMedia.length > 1}
                  showThumbnails={allMedia.length > 1}
                  activeIndex={activeIndex}
                  onItemChange={(e) => setActiveIndex(e.index)}
                  item={(item) => (
                    <div className="w-full flex items-center justify-center" style={{ aspectRatio: ASPECTS[aspectKey], maxHeight: '42vh' }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.url || ''}
                        alt={item.name || ''}
                        className="w-full h-full object-contain cursor-pointer"
                        onClick={() => {
                          const idx = displayUrls.indexOf(item.url || '');
                          openLightboxOriginal(idx >= 0 ? idx : 0);
                        }}
                      />
                    </div>
                  )}
                  thumbnail={(item) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.url || ''} alt={item.name || ''} style={{ width: '64px', height: '64px', objectFit: 'cover' }} />
                  )}
                  style={{ width: '100%' }}
                />
              ) : (
                <div
                  className="w-full flex items-center justify-center text-white/60 border border-dashed border-white/25 rounded-2xl py-16 text-sm"
                >
                  {t('NoPhotosYet')}
                </div>
              )}

              <div className="mt-3 flex gap-2 justify-end flex-wrap">
                <Button
                  label={t('EditCrop')}
                  icon="pi pi-crop"
                  size="small"
                  outlined
                  onClick={() => setStep(2)}
                  disabled={allMedia.length === 0}
                />
                <Button label={t('AddPhotos')} icon="pi pi-plus" size="small" onClick={triggerFilePicker} />
              </div>

              {allMedia.length > 0 && (
                <div
                  className="mt-4 p-3 rounded-xl border"
                  style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
                >
                  <div className="text-xs font-semibold mb-2" style={{ color: 'var(--text)' }}>
                    {t('ManagePhotos', { count: allMedia.length })}
                  </div>
                  <div className="grid grid-cols-4 gap-2 max-h-32 overflow-y-auto">
                    {allMedia.map((f, idx) => (
                      <div key={idx} className="relative group">
                        <button
                          type="button"
                          className="w-full aspect-square rounded-lg overflow-hidden border-2 block"
                          style={{ borderColor: idx === activeIndex ? 'var(--primary)' : 'transparent' }}
                          onClick={() => setActiveIndex(idx)}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={allMediaPreviewUrls[idx]} alt={f.name} className="w-full h-full object-cover" />
                        </button>
                        <button
                          type="button"
                          className="absolute top-1 right-1 bg-red-600/90 hover:bg-red-600 text-white rounded-full w-5 h-5 flex items-center justify-center text-[10px] opacity-0 group-hover:opacity-100 transition"
                          onClick={() => removeMediaAt(idx)}
                          title={t('RemovePhoto')}
                          aria-label={t('RemovePhoto')}
                        >
                          <i className="pi pi-times text-[10px]" />
                        </button>
                        {mediaIsExisting[idx] && (
                          <span
                            className="absolute bottom-1 left-1 text-white text-[10px] px-1.5 py-0.5 rounded font-medium"
                            style={{ backgroundColor: 'var(--primary)' }}
                          >
                            {t('ExistingBadge')}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right meta form */}
          <div
            className="border-t lg:border-t-0 lg:border-l p-4 space-y-5 overflow-y-auto"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-secondary)' }}
          >
            <div>
              <label className="block text-sm font-semibold mb-1.5" style={{ color: 'var(--text)' }}>
                {t('CaptionLabel')}
              </label>
              <textarea
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder={t('Caption')}
                className="w-full p-3 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/40"
                style={{
                  backgroundColor: 'var(--input-bg)',
                  borderColor: 'var(--input-border)',
                  color: 'var(--text)',
                }}
                maxLength={2200}
                rows={4}
              />
              <div className="text-xs mt-1 text-right" style={{ color: 'var(--text-secondary)' }}>
                {caption.length}/2200
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold mb-1.5" style={{ color: 'var(--text)' }}>
                {t('TagsLabel')}
              </label>
              <Chips
                value={tags}
                onChange={(e) => setTags((e.value || []).filter((tg: string) => tg.trim() !== ''))}
                separator=","
                placeholder={t('AddTags')}
                className="w-full"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold mb-2" style={{ color: 'var(--text)' }}>
                {t('Privacy')}
              </label>
              <div className="grid grid-cols-1 gap-2">
                {privacyOptions.map((opt) => {
                  const active = privacyLevel === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setPrivacyLevel(opt.value)}
                      className="flex items-center gap-3 border rounded-xl p-3 text-left transition-colors"
                      style={{
                        borderColor: active ? 'var(--primary)' : 'var(--border)',
                        backgroundColor: active ? 'var(--primary-subtle)' : 'transparent',
                      }}
                    >
                      <div
                        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: active ? 'var(--primary)' : 'var(--bg-hover)',
                          color: active ? '#fff' : 'var(--text-secondary)',
                        }}
                      >
                        <i className={`${opt.icon} text-sm`} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                          {opt.label}
                        </div>
                        <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                          {opt.description}
                        </div>
                      </div>
                      {active && <i className="pi pi-check text-sm" style={{ color: 'var(--primary)' }} />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold mb-1.5" style={{ color: 'var(--text)' }}>
                {t('LocationLabel')}
              </label>
              <LocationIQAutoComplete
                apiKey={process.env.NEXT_PUBLIC_LOCATIONIQ_API_KEY || ''}
                onSelect={(place) => setSelectedPlace(place)}
                placeholder={t('AddLocation')}
                className="mb-2"
              />
              {selectedPlace && (
                <div
                  className="p-3 rounded-xl text-sm border flex items-start justify-between gap-2"
                  style={{ backgroundColor: 'var(--primary-subtle)', borderColor: 'var(--primary)' }}
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate" style={{ color: 'var(--text)' }}>
                      {selectedPlace.placeName}
                    </div>
                    <div className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                      <span className="font-medium">{t('Coordinates')}:</span> {selectedPlace.coordinates.join(', ')}
                    </div>
                    <div className="mt-1 text-xs">
                      <a
                        href={`https://www.google.com/maps?q=${selectedPlace.coordinates[1]},${selectedPlace.coordinates[0]}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline break-words"
                        style={{ color: 'var(--primary)' }}
                      >
                        {selectedPlace.fullAddress}
                      </a>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedPlace(null)}
                    className="opacity-60 hover:opacity-100 shrink-0"
                    style={{ color: 'var(--text)' }}
                    aria-label={t('Cancel')}
                  >
                    <i className="pi pi-times text-xs" />
                  </button>
                </div>
              )}
            </div>

            <div className="pt-2 flex items-center gap-2 border-t" style={{ borderColor: 'var(--border)' }}>
              <Button label={t('Cancel')} className="p-button-text" onClick={handleClose} disabled={uploading} />
              <span className="flex-1" />
              <Button
                label={uploading ? t('Saving') : t('SaveChanges')}
                icon={uploading ? 'pi pi-spin pi-spinner' : 'pi pi-check'}
                onClick={updatePostSafe}
                disabled={uploading}
              />
            </div>
          </div>
        </div>
      )}

      {/* Crop step */}
      {step === 2 && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_280px] overflow-hidden">
          <div className="relative bg-black flex flex-col justify-between overflow-hidden min-h-[320px]">
            <div className="relative flex-1 w-full flex items-center justify-center p-4 overflow-hidden">
              <div
                className="relative w-full max-w-[560px] max-h-full"
                style={{ aspectRatio: ASPECTS[aspectKey], maxHeight: '100%' }}
              >
                {allMediaPreviewUrls[activeIndex] && (
                  <Cropper
                    image={allMediaPreviewUrls[activeIndex]}
                    crop={crop}
                    zoom={zoom}
                    aspect={ASPECTS[aspectKey]}
                    onCropChange={setCrop}
                    onZoomChange={setZoom}
                    onCropComplete={onCropComplete}
                    showGrid={false}
                    objectFit="contain"
                  />
                )}
              </div>
            </div>

            <div className="p-3 bg-black/75 backdrop-blur-sm border-t border-white/10 z-10">
              <div className="flex items-center gap-2 overflow-x-auto">
                {allMedia.map((f, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={async () => {
                      await applyCropForCurrent();
                      setActiveIndex(idx);
                      setCrop({ x: 0, y: 0 });
                      setZoom(1);
                    }}
                    className={`relative w-14 h-14 rounded-lg overflow-hidden border-2 shrink-0 ${
                      idx === activeIndex ? 'ring-2 ring-white/40' : 'border-transparent opacity-75 hover:opacity-100'
                    }`}
                    style={{ borderColor: idx === activeIndex ? 'var(--primary)' : 'transparent' }}
                    title={f.name}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={allMediaPreviewUrls[idx]} alt={f.name} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div
            className="border-t lg:border-t-0 lg:border-l p-4 space-y-5 overflow-y-auto"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-secondary)' }}
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                  {t('Zoom')}
                </span>
                <span className="text-xs font-mono" style={{ color: 'var(--text-secondary)' }}>
                  {zoom.toFixed(1)}x
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={3}
                step={0.01}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="w-full accent-[var(--primary)]"
              />
            </div>

            <div className="space-y-2">
              <div className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                {t('AspectRatio')}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['square', 'portrait', 'landscape'] as AspectKey[]).map((k) => {
                  const active = aspectKey === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setAspectKey(k)}
                      className="px-3 py-2 rounded-xl border text-sm font-medium transition-colors"
                      style={{
                        borderColor: active ? 'var(--primary)' : 'var(--border)',
                        backgroundColor: active ? 'var(--primary-subtle)' : 'transparent',
                        color: active ? 'var(--primary)' : 'var(--text)',
                      }}
                    >
                      {k === 'square' ? '1:1' : k === 'portrait' ? '4:5' : '16:9'}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--border)' }}>
              <Button
                label={t('RemovePhoto')}
                icon="pi pi-trash"
                className="p-button-text p-button-danger w-full"
                onClick={() => removeMediaAt(activeIndex)}
                disabled={allMedia.length === 0}
              />
              <Button
                label={t('Done')}
                icon="pi pi-check"
                className="w-full"
                onClick={async () => {
                  await applyCropForCurrent();
                  setStep(3);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Lightbox */}
      {lightboxActive && (
        <Galleria
          value={allMedia.map((file, idx) => ({ url: allMediaPreviewUrls[idx], name: file.name }))}
          activeIndex={lightboxActiveIndex}
          fullScreen
          showItemNavigators
          showThumbnails
          item={lightboxItemTemplate}
          thumbnail={lightboxThumbnailTemplate}
          onHide={() => setLightboxActive(false)}
          style={{ background: 'rgba(0,0,0,0.9)' }}
        />
      )}
    </Dialog>
  );
};

export default EditPostDialog;
