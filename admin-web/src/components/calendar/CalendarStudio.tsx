import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  FileDown,
  FileText,
  Image as ImageIcon,
  Layers,
  Plus,
  RefreshCw,
  Save,
  Sliders,
  Trash2,
  Undo2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  CalendarAdElement,
  CalendarAdPlacement,
  CalendarMonth,
  CalendarProject,
} from '../../types/calendar';
import { ENGLISH_MONTHS } from '../../types/calendar';
import {
  deleteCalendar,
  duplicateCalendar,
  getAllCalendars,
  saveCalendar,
} from '../../lib/calendarStorage';
import {
  exportCalendarMonthAsImage,
  exportCalendarMonthAsPdf,
  exportFullCalendarAsPdf,
  type CalendarExportProgress,
} from '../../lib/calendarExport';
import {
  readImageFileAsDataUrl,
  renderPdfPagesToImages,
} from '../../lib/calendarPdfParser';
import { syncCalendarWithCloud } from '../../lib/calendarCloud';
import { CalendarSheet } from './CalendarSheet';
import { CalendarListModal } from './CalendarListModal';
import { getCalendarSheetDimensions } from './calendarLayout';

const CSS_PIXELS_PER_INCH = 96;

const pxToInches = (pixels: number) => Number((pixels / CSS_PIXELS_PER_INCH).toFixed(2));
const inchesToPx = (inches: number) => Math.round(inches * CSS_PIXELS_PER_INCH);
const formatInches = (pixels: number) => `${pxToInches(pixels).toFixed(2)} in`;

export const CalendarStudio: React.FC = () => {
  const [calendars, setCalendars] = useState<CalendarProject[]>([]);
  const [activeCalendar, setActiveCalendar] = useState<CalendarProject | null>(null);
  const [activeMonthIndex, setActiveMonthIndex] = useState<number>(0);
  const [selectedAdId, setSelectedAdId] = useState<string | null>(null);
  const [scale, setScale] = useState<number>(0.85);
  const [isListModalOpen, setIsListModalOpen] = useState<boolean>(false);
  const [isExtractingPdf, setIsExtractingPdf] = useState<boolean>(false);
  const [pdfExtractionStatus, setPdfExtractionStatus] = useState<string>('');
  const [canUndoImage, setCanUndoImage] = useState(false);
  const imageUndoStackRef = useRef<Array<{
    calendar: CalendarProject;
    selectedAdId: string | null;
  }>>([]);
  const activeCalendarRef = useRef<CalendarProject | null>(null);

  // UI Navigation & Dropdown State
  const [inspectorTab, setInspectorTab] = useState<'ads' | 'layout'>('ads');
  const [isImportDropdownOpen, setIsImportDropdownOpen] = useState<boolean>(false);
  const [isExportPreviewOpen, setIsExportPreviewOpen] = useState(false);
  const [previewMonthIndex, setPreviewMonthIndex] = useState(0);
  const [calendarCloudSyncStatus, setCalendarCloudSyncStatus] = useState<
    'idle' | 'syncing' | 'synced' | 'error'
  >('idle');
  const [calendarCloudSyncError, setCalendarCloudSyncError] = useState<string | null>(null);
  const [isSavingCalendar, setIsSavingCalendar] = useState(false);

  // Export State
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<CalendarExportProgress | null>(null);
  const [stagingMonth, setStagingMonth] = useState<CalendarMonth | null>(null);

  const stagingContainerRef = useRef<HTMLDivElement>(null);
  activeCalendarRef.current = activeCalendar;

  const rememberImageUndo = () => {
    if (!activeCalendar) return;
    imageUndoStackRef.current.push({ calendar: activeCalendar, selectedAdId });
    if (imageUndoStackRef.current.length > 10) imageUndoStackRef.current.shift();
    setCanUndoImage(true);
  };

  const undoLastImageChange = React.useCallback(() => {
    const snapshot = imageUndoStackRef.current.pop();
    if (!snapshot) return;
    setCanUndoImage(imageUndoStackRef.current.length > 0);
    const restoredCalendar = { ...snapshot.calendar, updatedAt: Date.now() };
    setActiveCalendar(restoredCalendar);
    setSelectedAdId(snapshot.selectedAdId);
    void saveCalendar(restoredCalendar);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z' || event.shiftKey) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || target.closest('input:not([type="file"]), textarea, select, [contenteditable="true"]'))
      ) {
        return;
      }
      if (imageUndoStackRef.current.length === 0) return;
      event.preventDefault();
      undoLastImageChange();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undoLastImageChange]);

  useEffect(() => {
    imageUndoStackRef.current = [];
    setCanUndoImage(false);
  }, [activeCalendar?.id]);

  const loadCalendars = React.useCallback(async () => {
    try {
      const list = await getAllCalendars();
      setCalendars(list);
      if (list.length > 0) {
        setActiveCalendar((prev) => (prev ? list.find((c) => c.id === prev.id) || list[0] : list[0]));
      }
    } catch (err) {
      console.error('Failed to load calendars:', err);
    }
  }, []);

  useEffect(() => {
    void loadCalendars();
  }, [loadCalendars]);

  useEffect(() => {
    if (!activeCalendar) return;
    const calendarSnapshot = activeCalendar;
    let cancelled = false;
    const timeout = window.setTimeout(() => {
      setCalendarCloudSyncStatus('syncing');
      setCalendarCloudSyncError(null);
      void syncCalendarWithCloud(calendarSnapshot).then((syncedCalendar) => {
        if (cancelled) return;
        setCalendarCloudSyncStatus('synced');
        setCalendars((previous) => previous.map((calendar) =>
          calendar.id === syncedCalendar.id ? syncedCalendar : calendar
        ));
        if (
          syncedCalendar.updatedAt > calendarSnapshot.updatedAt &&
          activeCalendarRef.current?.id === calendarSnapshot.id &&
          activeCalendarRef.current.updatedAt === calendarSnapshot.updatedAt
        ) {
          setActiveCalendar(syncedCalendar);
        }
      }).catch((error: unknown) => {
        console.error('Failed to sync calendar to Convex:', error);
        if (!cancelled) {
          setCalendarCloudSyncStatus('error');
          setCalendarCloudSyncError(
            error instanceof Error ? error.message : 'Calendar cloud sync failed.'
          );
        }
      });
    }, 750);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [activeCalendar]);

  const publicCalendarUrl = (calendar: CalendarProject) =>
    `${window.location.origin}/calendar/${encodeURIComponent(calendar.id)}?month=current`;

  const applySyncedCalendar = (calendar: CalendarProject, syncedCalendar: CalendarProject) => {
    setCalendars((previous) => previous.map((item) =>
      item.id === syncedCalendar.id ? syncedCalendar : item
    ));
    if (
      activeCalendarRef.current?.id === calendar.id &&
      activeCalendarRef.current.updatedAt <= syncedCalendar.updatedAt
    ) {
      setActiveCalendar(syncedCalendar);
    }
  };

  const handleSaveCalendar = async () => {
    if (!activeCalendar) return;
    const snapshot = {
      ...activeCalendar,
      updatedAt: Math.max(Date.now(), activeCalendar.updatedAt + 1),
    };
    setIsSavingCalendar(true);
    setCalendarCloudSyncStatus('syncing');
    setCalendarCloudSyncError(null);

    try {
      await saveCalendar(snapshot);
      const syncedCalendar = await syncCalendarWithCloud(snapshot);
      applySyncedCalendar(snapshot, syncedCalendar);
      if (
        activeCalendarRef.current?.id === snapshot.id &&
        activeCalendarRef.current.updatedAt <= syncedCalendar.updatedAt
      ) {
        setCalendarCloudSyncStatus('synced');
      }
    } catch (error) {
      console.error('Failed to save calendar:', error);
      setCalendarCloudSyncStatus('error');
      setCalendarCloudSyncError(
        error instanceof Error ? error.message : 'Calendar save or cloud sync failed.'
      );
    } finally {
      setIsSavingCalendar(false);
    }
  };

  const handleOpenPublicCalendar = async (calendar: CalendarProject) => {
    const popup = window.open('about:blank', '_blank');
    if (!popup) {
      alert('Allow pop-ups to open the public calendar.');
      return;
    }

    try {
      setCalendarCloudSyncStatus('syncing');
      setCalendarCloudSyncError(null);
      const syncedCalendar = await syncCalendarWithCloud(calendar);
      applySyncedCalendar(calendar, syncedCalendar);
      if (calendar.id === activeCalendarRef.current?.id) {
        setCalendarCloudSyncStatus('synced');
      }
      popup.opener = null;
      popup.location.replace(publicCalendarUrl(calendar));
    } catch (error) {
      console.error('Failed to sync calendar before opening public link:', error);
      popup.close();
      if (calendar.id === activeCalendarRef.current?.id) {
        setCalendarCloudSyncStatus('error');
        setCalendarCloudSyncError(
          error instanceof Error ? error.message : 'Calendar cloud sync failed.'
        );
      }
      alert('Could not sync the calendar to Convex. Your browser copy is still saved.');
    }
  };

  const handleCopyPublicCalendarLink = async (calendar: CalendarProject) => {
    const url = publicCalendarUrl(calendar);
    try {
      setCalendarCloudSyncStatus('syncing');
      setCalendarCloudSyncError(null);
      const syncedCalendar = await syncCalendarWithCloud(calendar);
      applySyncedCalendar(calendar, syncedCalendar);
      if (calendar.id === activeCalendarRef.current?.id) {
        setCalendarCloudSyncStatus('synced');
      }
    } catch (error) {
      console.error('Failed to sync calendar before copying public link:', error);
      if (calendar.id === activeCalendarRef.current?.id) {
        setCalendarCloudSyncStatus('error');
        setCalendarCloudSyncError(
          error instanceof Error ? error.message : 'Calendar cloud sync failed.'
        );
      }
      alert('Could not sync the calendar to Convex. The public link was not copied.');
      return;
    }

    try {
      await navigator.clipboard.writeText(url);
      alert(`Public calendar link copied to clipboard:\n${url}`);
    } catch (error) {
      console.error('Failed to copy public calendar link:', error);
      window.prompt('Calendar synced. Copy the public link:', url);
    }
  };

  const handleDuplicateCalendar = async (id: string) => {
    const cloned = await duplicateCalendar(id);
    if (cloned) {
      await loadCalendars();
      setActiveCalendar(cloned);
      setActiveMonthIndex(0);
      setSelectedAdId(null);
    }
  };

  const handleDeleteCalendar = async (id: string) => {
    if (confirm('Delete this calendar project? This cannot be undone.')) {
      await deleteCalendar(id);
      await loadCalendars();
      if (activeCalendar?.id === id) {
        const remaining = calendars.filter((c) => c.id !== id);
        setActiveCalendar(remaining[0] || null);
        setActiveMonthIndex(0);
        setSelectedAdId(null);
      }
    }
  };

  const handleCreateNewCalendar = async () => {
    const defaultYear = new Date().getFullYear() + 1;
    const defaultTitle = `Education News Calendar ${defaultYear}`;
    const title = prompt('Enter Calendar Title:', defaultTitle) || defaultTitle;
    const newCal: CalendarProject = {
      id: `cal_${Date.now()}`,
      title,
      year: defaultYear,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      months: ENGLISH_MONTHS.map((monthName, idx) => ({
        id: `m_${Date.now()}_${idx}`,
        monthIndex: idx,
        monthName,
        backgroundImageUrl: '',
        ads: [],
        outerBorderWidth: 160,
        outerBorderHeight: 80,
        showLeftBorder: false,
        showRightBorder: true,
        showTopBorder: true,
        showBottomBorder: true,
      })),
    };

    await saveCalendar(newCal);
    await loadCalendars();
    setActiveCalendar(newCal);
    setActiveMonthIndex(0);
  };

  // Active Month & Active Ad Helpers
  const currentMonth = activeCalendar?.months[activeMonthIndex] || null;
  const selectedAd = currentMonth?.ads.find((a) => a.id === selectedAdId) || null;
  const previewMonth = activeCalendar?.months[previewMonthIndex] || currentMonth;
  const previewDimensions = previewMonth ? getCalendarSheetDimensions(previewMonth) : { width: 595, height: 842 };
  const previewScale = Math.max(
    0.25,
    Math.min(
      0.7,
      (window.innerWidth - 64) / previewDimensions.width,
      (window.innerHeight - 280) / previewDimensions.height
    )
  );

  const updateCurrentMonth = (updater: (prev: CalendarMonth) => CalendarMonth) => {
    if (!activeCalendar || !currentMonth) return;
    const updatedMonth = updater(currentMonth);
    const borderChanged =
      updatedMonth.outerBorderWidth !== currentMonth.outerBorderWidth ||
      updatedMonth.outerBorderHeight !== currentMonth.outerBorderHeight ||
      updatedMonth.showRightBorder !== currentMonth.showRightBorder ||
      updatedMonth.showTopBorder !== currentMonth.showTopBorder ||
      updatedMonth.showBottomBorder !== currentMonth.showBottomBorder;
    const sharedBorderSettings = {
      outerBorderWidth: updatedMonth.outerBorderWidth,
      outerBorderHeight: updatedMonth.outerBorderHeight,
      outerBorderRight: updatedMonth.outerBorderWidth,
      outerBorderTop: updatedMonth.outerBorderHeight,
      outerBorderBottom: updatedMonth.outerBorderHeight,
      showLeftBorder: false,
      showRightBorder: updatedMonth.showRightBorder,
      showTopBorder: updatedMonth.showTopBorder,
      showBottomBorder: updatedMonth.showBottomBorder,
    };
    const updatedMonths = activeCalendar.months.map((month, index) => {
      const monthToUpdate = index === activeMonthIndex ? updatedMonth : month;
      return borderChanged
        ? { ...monthToUpdate, ...sharedBorderSettings }
        : monthToUpdate;
    });

    const updatedCal: CalendarProject = {
      ...activeCalendar,
      months: updatedMonths,
      updatedAt: Date.now(),
    };

    setActiveCalendar(updatedCal);
    void saveCalendar(updatedCal);
  };

  const updateAdAcrossMonths = (adId: string, updater: (ad: CalendarAdElement) => CalendarAdElement) => {
    if (!activeCalendar || !currentMonth) return;
    const targetAd = currentMonth.ads.find((ad) => ad.id === adId);
    if (!targetAd) return;
    const shouldShare = Boolean(targetAd.sharedId);

    const updatedMonths = activeCalendar.months.map((month, index) => ({
      ...month,
      ads: month.ads.map((ad) => {
        const matches = shouldShare
          ? ad.zone === targetAd.zone && ad.sharedId === targetAd.sharedId
          : index === activeMonthIndex && ad.id === adId;
        return matches ? updater(ad) : ad;
      }),
    }));
    const updatedCal = { ...activeCalendar, months: updatedMonths, updatedAt: Date.now() };
    setActiveCalendar(updatedCal);
    void saveCalendar(updatedCal);
  };

  // 1-Click Preset Border Ad Adders
  const handleAddPresetAd = (type: CalendarAdPlacement, zone: 'inner' | 'outer' = 'inner') => {
    if (!activeCalendar || !currentMonth) return;

    const hasRight = currentMonth.showRightBorder ?? (currentMonth.outerBorderWidth === undefined || currentMonth.outerBorderWidth > 0);
    const hasTop = currentMonth.showTopBorder ?? (currentMonth.outerBorderHeight === undefined || currentMonth.outerBorderHeight > 0);
    const hasBottom = currentMonth.showBottomBorder ?? (currentMonth.outerBorderHeight === undefined || currentMonth.outerBorderHeight > 0);

    const bRight = hasRight ? (currentMonth.outerBorderRight ?? currentMonth.outerBorderWidth ?? 160) : 0;
    const bTop = hasTop ? (currentMonth.outerBorderTop ?? currentMonth.outerBorderHeight ?? 80) : 0;
    const bBottom = hasBottom ? (currentMonth.outerBorderBottom ?? currentMonth.outerBorderHeight ?? 80) : 0;

    const { width: totalW, height: totalH } = getCalendarSheetDimensions(currentMonth);

    let coords = { x: 50, y: 50, width: 200, height: 100, label: 'Ad Banner' };

    if (zone === 'outer') {
      switch (type) {
        case 'top_banner':
          coords = { x: 0, y: 0, width: totalW, height: bTop > 0 ? bTop : 80, label: 'Top Border Ad' };
          break;
        case 'bottom_strip':
          coords = {
            x: 0,
            y: totalH - (bBottom > 0 ? bBottom : 80),
            width: totalW,
            height: bBottom > 0 ? bBottom : 80,
            label: 'Bottom Border Ad',
          };
          break;
        case 'right_column':
          coords = {
            x: 595,
            y: bTop,
            width: bRight > 0 ? bRight : 160,
            height: 842,
            label: 'Right Column Ad',
          };
          break;
        default:
          coords = {
            x: 10,
            y: 10,
            width: 140,
            height: 120,
            label: 'Outer Border Ad',
          };
          break;
      }
    } else {
      switch (type) {
        case 'top_banner':
          coords = { x: 0, y: 0, width: 595, height: 75, label: 'Top Masthead Banner' };
          break;
        case 'right_column':
          coords = { x: 450, y: 140, width: 145, height: 220, label: 'Right Sidebar Ad' };
          break;
        case 'bottom_strip':
          coords = { x: 0, y: 670, width: 595, height: 172, label: 'Bottom Strip Ad' };
          break;
        case 'empty_cell':
          coords = { x: 75, y: 220, width: 115, height: 90, label: 'Empty Grid Cell Ad' };
          break;
        case 'custom':
        default:
          coords = { x: 180, y: 350, width: 240, height: 140, label: 'Custom Sponsor Ad' };
          break;
      }
    }

    const sharedId = zone === 'outer'
      ? `shared_ad_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
      : undefined;
    const newAd: CalendarAdElement = {
      id: sharedId ?? `ad_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      ...(sharedId ? { sharedId } : {}),
      x: coords.x,
      y: coords.y,
      width: coords.width,
      height: coords.height,
      label: coords.label,
      imageUrl: '',
      fit: 'fill',
      placementType: type,
      zone,
      zIndex: zone === 'outer' ? 30 : 20,
    };

    if (zone === 'inner') {
      const updatedMonths = activeCalendar.months.map((month, monthIndex) =>
        monthIndex === activeMonthIndex
          ? { ...month, ads: [...month.ads, newAd] }
          : month
      );
      const updatedCal = { ...activeCalendar, months: updatedMonths, updatedAt: Date.now() };
      setActiveCalendar(updatedCal);
      void saveCalendar(updatedCal);
      setSelectedAdId(newAd.id);
      return;
    }

    const isBorderBanner = zone === 'outer' &&
      (type === 'top_banner' || type === 'bottom_strip' || type === 'right_column');
    const sourceOuterAds = currentMonth.ads.filter(
      (ad) => ad.zone === 'outer' && ad.placementType !== 'left_column'
    );
    const existingBorderAds = isBorderBanner
      ? sourceOuterAds.filter((ad) => ad.placementType === type)
      : [];
    const borderAds = [...existingBorderAds, newAd];
    const getSlotCoords = (index: number) => {
      if (type === 'top_banner') {
        const slotWidth = totalW / borderAds.length;
        return { x: index * slotWidth, y: 0, width: slotWidth, height: bTop || 80 };
      }
      if (type === 'bottom_strip') {
        const slotWidth = totalW / borderAds.length;
        return {
          x: index * slotWidth,
          y: totalH - (bBottom || 80),
          width: slotWidth,
          height: bBottom || 80,
        };
      }
      const slotHeight = 842 / borderAds.length;
      return {
        x: 595,
        y: bTop + index * slotHeight,
        width: bRight || 160,
        height: slotHeight,
      };
    };

    const sharedBorderSettings = {
      outerBorderWidth: currentMonth.outerBorderWidth,
      outerBorderHeight: currentMonth.outerBorderHeight,
      outerBorderRight: currentMonth.outerBorderRight,
      outerBorderTop: currentMonth.outerBorderTop,
      outerBorderBottom: currentMonth.outerBorderBottom,
      showLeftBorder: false,
      showRightBorder: currentMonth.showRightBorder,
      showTopBorder: currentMonth.showTopBorder,
      showBottomBorder: currentMonth.showBottomBorder,
    };
    const nextOuterAds = isBorderBanner
      ? [
          ...sourceOuterAds.filter((ad) => ad.placementType !== type),
          ...borderAds.map((ad, index) => ({ ...ad, ...getSlotCoords(index) })),
        ]
      : [...sourceOuterAds, newAd];
    const updatedMonths = activeCalendar.months.map((month, monthIndex) => {
      const syncedBorderAds = nextOuterAds.map((ad) => {
        const sharedAdId = ad.sharedId ?? `shared_ad_${ad.id}`;
        return {
          ...ad,
          id: `${sharedAdId}_${monthIndex}`,
          sharedId: sharedAdId,
        };
      });
      const ads = month.ads.filter((ad) => ad.zone !== 'outer' && ad.placementType !== 'left_column');
      return { ...month, ...sharedBorderSettings, ads: [...ads, ...syncedBorderAds] };
    });
    const updatedCal = { ...activeCalendar, months: updatedMonths, updatedAt: Date.now() };
    setActiveCalendar(updatedCal);
    void saveCalendar(updatedCal);
    setSelectedAdId(`${newAd.id}_${activeMonthIndex}`);
  };

  // Update Ad Coordinates (from react-rnd drag & resize)
  const handleUpdateAdCoords = (
    adId: string,
    coords: { x: number; y: number; width: number; height: number }
  ) => {
    updateAdAcrossMonths(adId, (ad) => ({
      ...ad,
      ...coords,
      ...(ad.zone === 'outer' ? { x: Math.max(0, coords.x), y: Math.max(0, coords.y) } : {}),
    }));
  };

  // Delete Ad
  const handleDeleteAd = (adId: string) => {
    if (!activeCalendar || !currentMonth) return;
    const targetAd = currentMonth.ads.find((ad) => ad.id === adId);
    if (!targetAd) return;
    const shouldShare = Boolean(targetAd.sharedId);
    const updatedMonths = activeCalendar.months.map((month, index) => ({
      ...month,
      ads: month.ads.filter((ad) =>
        shouldShare
          ? !(ad.zone === targetAd.zone && ad.sharedId === targetAd.sharedId)
          : index !== activeMonthIndex || ad.id !== adId
      ),
    }));
    const updatedCal = { ...activeCalendar, months: updatedMonths, updatedAt: Date.now() };
    setActiveCalendar(updatedCal);
    void saveCalendar(updatedCal);
    if (selectedAdId === adId) {
      setSelectedAdId(null);
    }
  };

  const handleToggleDateAdSync = (adId: string) => {
    if (!activeCalendar || !currentMonth) return;
    const targetAd = currentMonth.ads.find((ad) => ad.id === adId);
    if (!targetAd || targetAd.zone === 'outer' || targetAd.placementType !== 'empty_cell') return;

    if (targetAd.sharedId) {
      const independentId = `ad_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const updatedMonths = activeCalendar.months.map((month, index) => index === activeMonthIndex
        ? {
            ...month,
            ads: month.ads.map((ad) => ad.id === adId
              ? { ...ad, id: independentId, sharedId: undefined }
              : ad
            ),
          }
        : month
      );
      setSelectedAdId(independentId);
      const updatedCalendar = { ...activeCalendar, months: updatedMonths, updatedAt: Date.now() };
      setActiveCalendar(updatedCalendar);
      void saveCalendar(updatedCalendar);
      return;
    }

    const sharedId = `shared_date_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const updatedMonths = activeCalendar.months.map((month, monthIndex) => {
      const linkedAd = { ...targetAd, id: `${sharedId}_${monthIndex}`, sharedId };
      return {
        ...month,
        ads: monthIndex === activeMonthIndex
          ? month.ads.map((ad) => ad.id === adId ? linkedAd : ad)
          : [...month.ads, linkedAd],
      };
    });
    setSelectedAdId(`${sharedId}_${activeMonthIndex}`);
    const updatedCalendar = { ...activeCalendar, months: updatedMonths, updatedAt: Date.now() };
    setActiveCalendar(updatedCalendar);
    void saveCalendar(updatedCalendar);
  };

  // Upload or Add Multiple Ad Images for Auto-Scrolling Slideshow
  const handleUploadAdImages = async (e: React.ChangeEvent<HTMLInputElement>, adId: string) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    try {
      const files = Array.from(fileList);
      const dataUrls = await Promise.all(files.map(readImageFileAsDataUrl));

      rememberImageUndo();
      updateAdAcrossMonths(adId, (ad) => {
        const currentImages = (ad.images && ad.images.length > 0)
          ? ad.images
          : (ad.imageUrl ? [ad.imageUrl] : []);
        const updated = [...currentImages, ...dataUrls];
        return {
          ...ad,
          images: updated,
          imageUrl: updated[0] || ad.imageUrl,
          scrollInterval: ad.scrollInterval ?? 3.5,
          scrollMode: ad.scrollMode ?? 'carousel',
          label: ad.label || files[0].name.replace(/\.[^/.]+$/, ''),
        };
      });
    } catch (err) {
      console.error('Failed to read ad image(s):', err);
      alert('Could not read the uploaded ad image file(s).');
    } finally {
      e.target.value = '';
    }
  };

  const handleRemoveAdImage = (adId: string, imageIndex: number) => {
    rememberImageUndo();
    updateAdAcrossMonths(adId, (ad) => {
      const currentList = (ad.images && ad.images.length > 0)
        ? ad.images
        : (ad.imageUrl ? [ad.imageUrl] : []);
      const filtered = currentList.filter((_, idx) => idx !== imageIndex);
      return {
        ...ad,
        images: filtered,
        imageUrl: filtered[0] || '',
      };
    });
  };

  const handleSetAdAutoScroll = (
    adId: string,
    updates: { scrollInterval?: number; scrollMode?: 'carousel' | 'marquee' }
  ) => {
    updateAdAcrossMonths(adId, (ad) => ({ ...ad, ...updates }));
  };

  const handleSyncAdsAcrossMonths = () => {
    if (!activeCalendar || !currentMonth) return;
    const sourceAds = currentMonth.ads.filter(
      (ad) => ad.zone === 'outer' && ad.placementType !== 'left_column'
    );
    if (sourceAds.length === 0) return;
    if (!window.confirm(
      `Copy ${currentMonth.monthName}'s outer-border ads, positions, and border settings to all 12 months? Existing outer-border ads and border settings will be replaced. Date-section ads and calendar pages will stay unchanged.`
    )) {
      return;
    }

    rememberImageUndo();
    const sharedIds = sourceAds.map(
      (ad) => ad.sharedId ?? `shared_ad_${ad.id}_${Math.random().toString(36).slice(2, 7)}`
    );
    const sharedBorderSettings = {
      outerBorderWidth: currentMonth.outerBorderWidth,
      outerBorderHeight: currentMonth.outerBorderHeight,
      outerBorderRight: currentMonth.outerBorderRight,
      outerBorderTop: currentMonth.outerBorderTop,
      outerBorderBottom: currentMonth.outerBorderBottom,
      showLeftBorder: false,
      showRightBorder: currentMonth.showRightBorder,
      showTopBorder: currentMonth.showTopBorder,
      showBottomBorder: currentMonth.showBottomBorder,
    };
    const updatedMonths = activeCalendar.months.map((month, monthIndex) => ({
      ...month,
      ...sharedBorderSettings,
      ads: [
        ...month.ads.filter((ad) => ad.zone !== 'outer' && ad.placementType !== 'left_column'),
        ...sourceAds.map((ad, adIndex) => ({
          ...ad,
          id: `${sharedIds[adIndex]}_${monthIndex}`,
          sharedId: sharedIds[adIndex],
        })),
      ],
    }));
    const updatedCal = { ...activeCalendar, months: updatedMonths, updatedAt: Date.now() };
    const selectedAdIndex = sourceAds.findIndex((ad) => ad.id === selectedAdId);
    const selectedInnerAd = currentMonth.ads.find(
      (ad) => ad.id === selectedAdId && ad.zone !== 'outer'
    );
    setActiveCalendar(updatedCal);
    void saveCalendar(updatedCal);
    setSelectedAdId(
      selectedAdIndex >= 0
        ? `${sharedIds[selectedAdIndex]}_${activeMonthIndex}`
        : selectedInnerAd?.id ?? null
    );
  };

  // Unified File Upload Handler for Current Month Background
  const handleUploadFile = async (file: File) => {
    if (!activeCalendar || !currentMonth) return;

    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      // PDF: extract first page for this month
      try {
        setIsExtractingPdf(true);
        setPdfExtractionStatus('Rendering PDF page for this month...');
        const pages = await renderPdfPagesToImages(file);
        if (pages.length > 0) {
          updateCurrentMonth((m) => ({
            ...m,
            backgroundImageUrl: pages[0],
          }));
        } else {
          alert('No pages found in the uploaded PDF.');
        }
      } catch (err: any) {
        console.error('PDF extraction error:', err);
        alert('Failed to extract page from PDF: ' + (err?.message || 'Check PDF file'));
      } finally {
        setIsExtractingPdf(false);
      }
    } else {
      // Direct image
      try {
        const dataUrl = await readImageFileAsDataUrl(file);
        updateCurrentMonth((m) => ({
          ...m,
          backgroundImageUrl: dataUrl,
        }));
      } catch (err: any) {
        console.error('Image read error:', err);
        alert('Failed to read image file: ' + (err?.message || 'Check image format'));
      }
    }
  };

  // Upload Background for Current Month via Input
  const handleUploadMonthBackground = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleUploadFile(file);
    }
    e.target.value = '';
  };

  // Auto-Extract ALL 12 Months from a Multi-Page PDF
  const handleImportFullCalendarPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeCalendar) return;

    try {
      setIsExtractingPdf(true);
      setPdfExtractionStatus('Processing 12-month PDF...');

      const pageImages = await renderPdfPagesToImages(file, (curr, tot) => {
        setPdfExtractionStatus(`Extracting page ${curr} of ${tot}...`);
      });

      if (pageImages.length === 0) {
        alert('No pages found in the PDF.');
        return;
      }

      // Map each extracted page to months
      const updatedMonths = activeCalendar.months.map((m, idx) => {
        if (idx < pageImages.length) {
          return {
            ...m,
            backgroundImageUrl: pageImages[idx],
          };
        }
        return m;
      });

      const updatedCal: CalendarProject = {
        ...activeCalendar,
        months: updatedMonths,
        updatedAt: Date.now(),
      };

      setActiveCalendar(updatedCal);
      await saveCalendar(updatedCal);
      alert(`Successfully imported ${Math.min(pageImages.length, 12)} calendar pages!`);
    } catch (err) {
      console.error('Failed to import full calendar PDF:', err);
      alert('Could not extract pages from PDF.');
    } finally {
      setIsExtractingPdf(false);
      setPdfExtractionStatus('');
    }
  };

  // Pre-load default Bhalerao PDF from public directory with 1 click
  const handleLoadSampleBhaleraoPdf = async () => {
    if (!activeCalendar) return;
    try {
      setIsExtractingPdf(true);
      setPdfExtractionStatus('Loading Bhalerao Calendar A4.pdf from library...');
      const response = await fetch('/bhalerao calender A4.pdf');
      const buffer = await response.arrayBuffer();

      const pageImages = await renderPdfPagesToImages(buffer, (curr, tot) => {
        setPdfExtractionStatus(`Rendering Bhalerao page ${curr} of ${tot}...`);
      });

      const updatedMonths = activeCalendar.months.map((m, idx) => {
        if (idx < pageImages.length) {
          return {
            ...m,
            backgroundImageUrl: pageImages[idx],
          };
        }
        return m;
      });

      const updatedCal: CalendarProject = {
        ...activeCalendar,
        title: 'Bhalerao Calendar 2026',
        months: updatedMonths,
        updatedAt: Date.now(),
      };

      setActiveCalendar(updatedCal);
      await saveCalendar(updatedCal);
      alert(`Loaded all 12 months from Bhalerao Calendar PDF!`);
    } catch (err) {
      console.error('Failed to load sample PDF:', err);
      alert('Could not load sample PDF.');
    } finally {
      setIsExtractingPdf(false);
      setPdfExtractionStatus('');
    }
  };

  // Export Single Month PNG
  const handleExportMonthPng = async (monthToExport: CalendarMonth | null = currentMonth) => {
    if (!monthToExport) return;
    try {
      setIsExporting(true);
      setExportProgress({ current: 1, total: 1, status: `Rendering ${monthToExport.monthName} image...` });
      setStagingMonth(monthToExport);

      // Allow staging render to mount
      await new Promise((r) => setTimeout(r, 400));
      await exportCalendarMonthAsImage('calendar-export-stage-sheet', `${activeCalendar?.title || 'Calendar'}_${monthToExport.monthName}_2026.png`);
    } catch (err) {
      console.error('PNG export failed:', err);
      alert('Failed to export calendar image.');
    } finally {
      setIsExporting(false);
      setExportProgress(null);
      setStagingMonth(null);
    }
  };

  // Export Single Month PDF
  const handleExportMonthPdf = async (monthToExport: CalendarMonth | null = currentMonth) => {
    if (!monthToExport) return;
    try {
      setIsExporting(true);
      setExportProgress({ current: 1, total: 1, status: `Generating ${monthToExport.monthName} PDF...` });
      setStagingMonth(monthToExport);

      await new Promise((r) => setTimeout(r, 400));
      await exportCalendarMonthAsPdf('calendar-export-stage-sheet', `${activeCalendar?.title || 'Calendar'}_${monthToExport.monthName}_2026.pdf`);
    } catch (err) {
      console.error('PDF export failed:', err);
      alert('Failed to export calendar PDF.');
    } finally {
      setIsExporting(false);
      setExportProgress(null);
      setStagingMonth(null);
    }
  };

  // Export Full 12 Months Multi-Page PDF
  const handleExportAll12MonthsPdf = async () => {
    if (!activeCalendar) return;
    try {
      setIsExporting(true);
      setExportProgress({ current: 0, total: activeCalendar.months.length, status: 'Starting multi-month PDF export...' });

      await exportFullCalendarAsPdf(
        activeCalendar,
        async (month) => {
          setStagingMonth(month);
          await new Promise((r) => setTimeout(r, 450));
          const el = document.getElementById('calendar-export-stage-sheet');
          if (!el) throw new Error('Staging element not found');
          return el;
        },
        (progress) => setExportProgress(progress),
        `${activeCalendar.title.replace(/[^a-zA-Z0-9_-]/g, '_')}_Full_2026.pdf`
      );
    } catch (err) {
      console.error('Full PDF export error:', err);
      alert('Failed to export 12-month PDF.');
    } finally {
      setIsExporting(false);
      setExportProgress(null);
      setStagingMonth(null);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 w-full bg-stone-100 overflow-hidden select-none">
      {/* ========================================================
          TOP HEADER & TOOLBAR
          ======================================================== */}
      <header className="bg-white border-b border-stone-200 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 shadow-2xs shrink-0 z-30">
        {/* Left: Branding & Calendar Switcher */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <div className="w-8 h-8 rounded-lg bg-red-600 text-white flex items-center justify-center font-black shadow-xs shrink-0">
            <CalendarDays size={18} />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsListModalOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg hover:bg-stone-100 transition-colors group cursor-pointer border border-transparent hover:border-stone-200"
              title="Click to switch or manage previous calendars"
            >
              <span className="text-sm font-black text-stone-900 group-hover:text-red-600 transition-colors truncate max-w-[42vw] sm:max-w-[24rem]">
                {activeCalendar?.title || 'Calendar Studio'}
              </span>
              <ChevronDown size={14} className="text-stone-400 group-hover:text-stone-700 transition-colors" />
            </button>

            <span className="hidden sm:inline-flex text-[10px] font-bold uppercase tracking-wider text-stone-500 bg-stone-100 px-2 py-0.5 rounded border border-stone-200/80">
              A4 Print
            </span>
          </div>
        </div>

        {/* Center: Clean Zoom Pill */}
        <div className="order-3 sm:order-none flex items-center bg-stone-100/90 rounded-lg p-0.5 border border-stone-200/80 shadow-2xs shrink-0">
          <button
            type="button"
            className="p-1 text-stone-600 hover:text-stone-900 hover:bg-white rounded transition-colors cursor-pointer"
            onClick={() => setScale((s) => Math.max(0.4, Number((s - 0.1).toFixed(2))))}
            title="Zoom Out"
          >
            <ZoomOut size={14} />
          </button>
          <span className="text-[11px] font-bold text-stone-700 px-2 min-w-[42px] text-center select-none">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            className="p-1 text-stone-600 hover:text-stone-900 hover:bg-white rounded transition-colors cursor-pointer"
            onClick={() => setScale((s) => Math.min(1.6, Number((s + 0.1).toFixed(2))))}
            title="Zoom In"
          >
            <ZoomIn size={14} />
          </button>
          <button
            type="button"
            className="p-1 text-stone-600 hover:text-stone-900 hover:bg-white rounded transition-colors ml-0.5 cursor-pointer"
            onClick={() => setScale(0.85)}
            title="Reset to 85%"
          >
            <RefreshCw size={12} />
          </button>
        </div>

        {/* Right: Actions (Public Link, Import dropdown, Export dropdown, New, Delete) */}
        <div className="order-2 sm:order-none flex flex-wrap items-center justify-between sm:justify-end gap-1.5 sm:gap-2 relative w-full min-w-0 sm:w-auto">
          {activeCalendar && (
            <button
              type="button"
              onClick={() => void handleSaveCalendar()}
              disabled={isSavingCalendar}
              className="pub-btn pub-btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5 font-bold"
              title="Save this calendar and sync it to public links"
              aria-label="Save calendar"
            >
              <Save size={13} />
              <span>{isSavingCalendar ? 'Saving…' : 'Save'}</span>
            </button>
          )}
          {/* Public Link Button */}
          {activeCalendar && (
            <button
              type="button"
              onClick={() => void handleOpenPublicCalendar(activeCalendar)}
              className="pub-btn pub-btn-secondary text-xs text-blue-700 border-blue-200 hover:bg-blue-50 py-1.5 px-3 flex items-center gap-1.5 font-bold"
              title="Open Public Calendar link for readers & sponsors"
              aria-label="Sync and open public calendar"
            >
              <ExternalLink size={13} />
              <span className="hidden sm:inline">Public Link</span>
            </button>
          )}
          {calendarCloudSyncStatus === 'syncing' && (
            <span className="text-[10px] font-semibold text-stone-500">Syncing…</span>
          )}
          {calendarCloudSyncStatus === 'synced' && (
            <span className="text-[10px] font-semibold text-emerald-700">Synced</span>
          )}
          {calendarCloudSyncStatus === 'error' && (
            <span
              role="alert"
              title={calendarCloudSyncError ?? 'Calendar cloud sync failed.'}
              className="text-[10px] font-semibold text-red-700"
            >
              Not synced
            </span>
          )}

          {/* Import Dropdown */}
          <div className="relative">
            <button
              type="button"
              aria-label="Import calendar data"
              title="Import calendar data"
              onClick={() => {
                setIsImportDropdownOpen((v) => !v);
                setIsExportPreviewOpen(false);
              }}
              className="pub-btn pub-btn-secondary text-xs py-1.5 px-3 flex items-center gap-1.5 font-semibold"
            >
              <Upload size={13} />
              <span className="hidden sm:inline">Import</span>
              <ChevronDown size={12} />
            </button>

            {isImportDropdownOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setIsImportDropdownOpen(false)}
                />
                <div className="absolute right-0 mt-1.5 w-56 bg-white rounded-xl shadow-xl border border-stone-200 py-1.5 z-50 animate-in fade-in zoom-in-95 duration-100">
                  <label className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer">
                    <Upload size={14} className="text-red-600 shrink-0" />
                    <div>
                      <div className="font-bold text-stone-800">Upload 12-Month PDF</div>
                      <div className="text-[10px] text-stone-400">Extracts 12 pages automatically</div>
                    </div>
                    <input
                      type="file"
                      accept=".pdf"
                      className="hidden"
                      onChange={(e) => {
                        setIsImportDropdownOpen(false);
                        handleImportFullCalendarPdf(e);
                      }}
                      disabled={isExtractingPdf}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      setIsImportDropdownOpen(false);
                      handleLoadSampleBhaleraoPdf();
                    }}
                    disabled={isExtractingPdf}
                    className="w-full text-left flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
                  >
                    <FileText size={14} className="text-amber-600 shrink-0" />
                    <div>
                      <div className="font-bold text-stone-800">Load Bhalerao 2026</div>
                      <div className="text-[10px] text-stone-400">Sample 12-page calendar</div>
                    </div>
                  </button>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setPreviewMonthIndex(activeMonthIndex);
              setIsExportPreviewOpen(true);
              setIsImportDropdownOpen(false);
            }}
            className="pub-btn pub-btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5 font-bold shadow-xs"
            disabled={isExporting || !activeCalendar}
            aria-label="Preview and export calendar"
            title="Preview and export calendar"
          >
            <Eye size={13} />
            <span className="hidden sm:inline">Preview & Export</span>
          </button>

          {/* New Calendar */}
          <button
            type="button"
            className="pub-btn pub-btn-secondary text-xs py-1.5 px-2.5"
            onClick={handleCreateNewCalendar}
            title="Create a new calendar project"
          >
            <Plus size={14} />
          </button>

          {/* Delete Calendar */}
          {activeCalendar && (
            <button
              type="button"
              className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
              onClick={() => handleDeleteCalendar(activeCalendar.id)}
              title="Delete this calendar project"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </header>

      {/* ========================================================
          MONTH SELECTOR TABS (12 MONTHS)
          ======================================================== */}
      <nav className="bg-white border-b border-stone-200 px-3 py-1.5 flex items-center justify-between shrink-0 z-20">
        <button
          type="button"
          onClick={() => {
            setActiveMonthIndex((i) => Math.max(0, i - 1));
            setSelectedAdId(null);
          }}
          disabled={activeMonthIndex === 0}
          className="p-1 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer shrink-0"
          title="Previous Month"
        >
          <ChevronLeft size={16} />
        </button>

        <div className="flex items-center gap-1 overflow-x-auto mx-2 scrollbar-none py-0.5">
          {activeCalendar?.months.map((month, idx) => {
            const isActive = activeMonthIndex === idx;
            const hasBg = Boolean(month.backgroundImageUrl);
            const adCount = month.ads.filter(
              (ad) => ad.zone !== 'outer' || ad.placementType !== 'left_column'
            ).length;

            return (
              <button
                key={month.id}
                type="button"
                onClick={() => {
                  setActiveMonthIndex(idx);
                  setSelectedAdId(null);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs transition-all shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-red-600 text-white font-bold shadow-xs'
                    : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100 font-semibold'
                }`}
              >
                <span>{month.monthName.slice(0, 3)}</span>
                {hasBg && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-amber-300' : 'bg-emerald-500'}`}
                    title="Background page ready"
                  />
                )}
                {adCount > 0 && (
                  <span
                    className={`text-[9px] px-1 py-0.2 rounded-full font-black ${
                      isActive ? 'bg-white/25 text-white' : 'bg-stone-200 text-stone-700'
                    }`}
                  >
                    {adCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveMonthIndex((i) => Math.min(11, i + 1));
            setSelectedAdId(null);
          }}
          disabled={activeMonthIndex === 11}
          className="p-1 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer shrink-0"
          title="Next Month"
        >
          <ChevronRight size={16} />
        </button>
      </nav>

      {/* ========================================================
          WORKSPACE BODY: WORKSPACE CANVAS & INSPECTOR SIDEBAR
          ======================================================== */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
        {/* 1. Main Canvas Area */}
        <div className="flex-1 min-h-0 min-w-0 overflow-auto p-2 sm:p-4 md:p-8 flex flex-col items-center justify-start relative bg-stone-100/90">
          {/* The Calendar Sheet Page Canvas */}
          {currentMonth ? (
            <div className="relative transition-transform duration-100 ease-out mb-24">
              <CalendarSheet
                month={currentMonth}
                scale={scale}
                interactive={true}
                selectedAdId={selectedAdId}
                onSelectAdId={setSelectedAdId}
                onUpdateAd={handleUpdateAdCoords}
                onDeleteAd={handleDeleteAd}
                onUploadFile={handleUploadFile}
                onUploadBackground={handleUploadMonthBackground}
              />
            </div>
          ) : (
            <div className="text-stone-400 text-sm mt-20">Select a month to start editing</div>
          )}

          {/* Floating Bottom Quick Placement Dock */}
          <div className="fixed bottom-2 sm:bottom-4 left-1/2 -translate-x-1/2 z-30 bg-white/95 backdrop-blur shadow-xl border border-stone-200/90 rounded-full px-3.5 py-2 flex items-center gap-2 max-w-[calc(100vw-1rem)] sm:max-w-2xl overflow-x-auto">
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 pl-1 hidden sm:inline">
              Place Ad:
            </span>

            <div className="flex items-center gap-1">
              <button
                type="button"
                className="px-2.5 py-1 text-xs font-bold rounded-full bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200/80 transition-colors cursor-pointer"
                onClick={() => handleAddPresetAd('top_banner', 'outer')}
                title="Add ad across top outside border"
              >
                Top Border
              </button>
              <button
                type="button"
                className="px-2.5 py-1 text-xs font-bold rounded-full bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200/80 transition-colors cursor-pointer"
                onClick={() => handleAddPresetAd('bottom_strip', 'outer')}
                title="Add ad across bottom outside border"
              >
                Bottom Border
              </button>
              <button
                type="button"
                className="px-2.5 py-1 text-xs font-bold rounded-full bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200/80 transition-colors cursor-pointer"
                onClick={() => handleAddPresetAd('right_column', 'outer')}
                title="Add ad on right outside column"
              >
                Right Col
              </button>
            </div>

            <div className="h-4 w-px bg-stone-200 mx-0.5" />

            <div className="flex items-center gap-1">
              <button
                type="button"
                className="px-2.5 py-1 text-xs font-bold rounded-full bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200/80 transition-colors cursor-pointer"
                onClick={() => handleAddPresetAd('empty_cell', 'inner')}
                title="Add ad in date cell"
              >
                Date Cell
              </button>
              <button
                type="button"
                className="px-2.5 py-1 text-xs font-bold rounded-full bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-200 transition-colors cursor-pointer"
                onClick={() => handleAddPresetAd('custom', 'inner')}
                title="Free draggable ad box"
              >
                + Free Box
              </button>
            </div>
          </div>
        </div>

        {/* 2. Right Inspector Sidebar */}
        <aside className="w-full max-h-[42vh] md:w-80 md:max-h-none bg-white border-t md:border-l md:border-t-0 border-stone-200 flex flex-col shrink-0 shadow-lg z-20 md:h-full overflow-hidden">
          {selectedAd ? (
            <div className="p-3.5 border-b border-stone-200 bg-stone-50/80 flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-xs font-black uppercase tracking-wider text-stone-800 m-0">
                  Ad Inspector
                </h2>
                <span className="text-[11px] text-stone-500">
                  {selectedAd.label || 'Selected Sponsor Banner'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAdId(null)}
                className="p-1.5 text-stone-400 hover:text-stone-700 hover:bg-stone-200/60 rounded-lg transition-colors cursor-pointer"
                title="Close Inspector"
              >
                <X size={15} />
              </button>
            </div>
          ) : (
            <div className="border-b border-stone-200 bg-stone-50/60 p-1 flex items-center shrink-0">
              <button
                type="button"
                onClick={() => setInspectorTab('ads')}
                className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  inspectorTab === 'ads'
                    ? 'bg-white text-stone-900 shadow-2xs'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                <Layers size={13} />
                <span>Ads ({currentMonth?.ads.length || 0})</span>
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('layout')}
                className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  inspectorTab === 'layout'
                    ? 'bg-white text-stone-900 shadow-2xs'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                <Sliders size={13} />
                <span>Page & Borders</span>
              </button>
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-4 space-y-4 min-h-0 pb-16">
            {selectedAd ? (
              <>
                {/* Selected Ad Details */}
                <div className="space-y-2">
                  <label className="text-xs font-bold text-stone-700 block">Ad Label / Name</label>
                  <input
                    type="text"
                    className="pub-input text-xs"
                    value={selectedAd.label || ''}
                    onChange={(e) => {
                      const newLabel = e.target.value;
                      updateAdAcrossMonths(selectedAd.id, (ad) => ({ ...ad, label: newLabel }));
                    }}
                    placeholder="e.g. Mangala Furniture Ad"
                  />
                </div>

                {selectedAd.zone !== 'outer' && selectedAd.placementType === 'empty_cell' && (
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      className="pub-btn pub-btn-secondary w-full justify-center text-xs"
                      onClick={() => handleToggleDateAdSync(selectedAd.id)}
                      title={selectedAd.sharedId
                        ? 'Keep this month’s date-cell ad independent'
                        : 'Copy this date-cell ad to all months and sync its edits'}
                    >
                      <RefreshCw size={13} />
                      {selectedAd.sharedId
                        ? 'Make This Month Independent'
                        : 'Sync Date Ad Across 12 Months'}
                    </button>
                    <p className="text-[10px] text-stone-500">
                      {selectedAd.sharedId
                        ? 'Its artwork, size, and position are linked across months.'
                        : 'This ad stays unique to this month unless you sync it.'}
                    </p>
                  </div>
                )}

                {selectedAd.zone === 'outer' &&
                  (selectedAd.placementType === 'top_banner' ||
                    selectedAd.placementType === 'bottom_strip' ||
                    selectedAd.placementType === 'right_column') && (
                    <button
                      type="button"
                      className="pub-btn pub-btn-secondary w-full justify-center text-xs"
                      onClick={() => {
                        if (
                          selectedAd.placementType === 'top_banner' ||
                          selectedAd.placementType === 'bottom_strip' ||
                          selectedAd.placementType === 'right_column'
                        ) {
                          handleAddPresetAd(selectedAd.placementType, 'outer');
                        }
                      }}
                    >
                      <Plus size={13} /> Add Another Ad in This Border
                    </button>
                  )}

                {/* Multi-Image Ad Manager & Auto-Scroll Setup */}
                <div className="space-y-2.5 bg-stone-50 p-2.5 rounded-xl border border-stone-200">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                      <ImageIcon size={13} className="text-red-600" />
                      <span>
                        Ad Images ({((selectedAd.images && selectedAd.images.length > 0) ? selectedAd.images : (selectedAd.imageUrl ? [selectedAd.imageUrl] : [])).length})
                      </span>
                    </label>
                    <button
                      type="button"
                      className="text-[10px] text-stone-600 font-semibold inline-flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed hover:text-red-700"
                      onClick={undoLastImageChange}
                      disabled={!canUndoImage}
                      title="Undo the last ad image change (Ctrl+Z / Cmd+Z)"
                    >
                      <Undo2 size={12} /> Undo image
                    </button>
                  </div>

                  {/* Thumbnails of all uploaded images */}
                  {(() => {
                    const currentImgList = (selectedAd.images && selectedAd.images.length > 0)
                      ? selectedAd.images
                      : (selectedAd.imageUrl ? [selectedAd.imageUrl] : []);

                    return (
                      <div className="space-y-2">
                        {currentImgList.length === 0 ? (
                          <div className="h-24 bg-white rounded-lg border border-dashed border-stone-300 p-2 flex flex-col items-center justify-center text-center">
                            <Upload size={18} className="text-stone-400 mb-1" />
                            <span className="text-xs font-semibold text-stone-600">No ad artwork uploaded</span>
                            <span className="text-[10px] text-stone-400">Upload 1 or multiple sponsor banners</span>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto p-0.5">
                            {currentImgList.map((src, idx) => (
                              <div
                                key={idx}
                                className="relative h-20 bg-white rounded-lg border border-stone-200 p-1 flex items-center justify-center overflow-hidden group shadow-2xs"
                              >
                                <img
                                  src={src}
                                  alt={`Slide ${idx + 1}`}
                                  className="max-h-full max-w-full object-contain"
                                />
                                <span className="absolute bottom-1 left-1 bg-black/60 backdrop-blur-xs text-white text-[9px] font-bold px-1.5 py-0.2 rounded">
                                  #{idx + 1}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveAdImage(selectedAd.id, idx)}
                                  className="absolute top-1 right-1 w-5 h-5 bg-red-600 hover:bg-red-700 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-xs cursor-pointer"
                                  title="Remove this image"
                                >
                                  <X size={11} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Upload More Images Button (supports selecting multiple!) */}
                        <label className="pub-btn pub-btn-secondary w-full text-center cursor-pointer text-xs justify-center font-bold">
                          <Plus size={13} /> {currentImgList.length > 0 ? 'Add More Images (Auto-scrolls)' : 'Upload Ad Image(s)'}
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            className="hidden"
                            onChange={(e) => handleUploadAdImages(e, selectedAd.id)}
                          />
                        </label>
                      </div>
                    );
                  })()}

                  {/* Auto-Scroll Controls if multiple images are present */}
                  {(((selectedAd.images && selectedAd.images.length > 0) ? selectedAd.images : (selectedAd.imageUrl ? [selectedAd.imageUrl] : [])).length > 1) && (
                    <div className="pt-2 border-t border-stone-200/80 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-stone-700">Auto-Scroll Animation</span>
                        <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded">
                          Active
                        </span>
                      </div>

                      {/* Mode selector: Carousel vs Marquee */}
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          className={`py-1 px-1.5 text-xs font-bold rounded border transition-colors ${
                            (selectedAd.scrollMode || 'carousel') === 'carousel'
                              ? 'bg-red-600 text-white border-red-600'
                              : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                          }`}
                          onClick={() => handleSetAdAutoScroll(selectedAd.id, { scrollMode: 'carousel' })}
                        >
                          Carousel (Fade)
                        </button>
                        <button
                          type="button"
                          className={`py-1 px-1.5 text-xs font-bold rounded border transition-colors ${
                            selectedAd.scrollMode === 'marquee'
                              ? 'bg-red-600 text-white border-red-600'
                              : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                          }`}
                          onClick={() => handleSetAdAutoScroll(selectedAd.id, { scrollMode: 'marquee' })}
                        >
                          Continuous Glide
                        </button>
                      </div>

                      {/* Speed selector */}
                      <div className="flex items-center justify-between pt-0.5">
                        <span className="text-[10px] text-stone-500 font-semibold">Change Speed:</span>
                        <div className="flex items-center gap-1">
                          {[2, 3.5, 5, 8].map((sec) => (
                            <button
                              key={sec}
                              type="button"
                              className={`px-1.5 py-0.5 text-[10px] font-bold rounded border transition-colors ${
                                (selectedAd.scrollInterval ?? 3.5) === sec
                                  ? 'bg-red-600 text-white border-red-600'
                                  : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                              }`}
                              onClick={() => handleSetAdAutoScroll(selectedAd.id, { scrollInterval: sec })}
                            >
                              {sec}s
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Sizing & Fit Mode */}
                <div className="pub-control-group pt-1">
                  <label className="text-xs font-bold text-stone-700">Scaling & Aspect Fit</label>
                  <div className="grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      className={`pub-btn text-xs py-1 px-1.5 justify-center ${(selectedAd.fit || 'fill') === 'fill' ? 'pub-btn-primary' : 'pub-btn-secondary'}`}
                      onClick={() => updateAdAcrossMonths(selectedAd.id, (ad) => ({ ...ad, fit: 'fill' }))}
                      title="Stretch edge-to-edge to fill slot"
                    >
                      Fill
                    </button>
                    <button
                      type="button"
                      className={`pub-btn text-xs py-1 px-1.5 justify-center ${selectedAd.fit === 'cover' ? 'pub-btn-primary' : 'pub-btn-secondary'}`}
                      onClick={() => updateAdAcrossMonths(selectedAd.id, (ad) => ({ ...ad, fit: 'cover' }))}
                      title="Crop overflow to fill slot"
                    >
                      Cover
                    </button>
                    <button
                      type="button"
                      className={`pub-btn text-xs py-1 px-1.5 justify-center ${selectedAd.fit === 'contain' ? 'pub-btn-primary' : 'pub-btn-secondary'}`}
                      onClick={() => updateAdAcrossMonths(selectedAd.id, (ad) => ({ ...ad, fit: 'contain' }))}
                      title="Fit inside without cropping"
                    >
                      Contain
                    </button>
                  </div>
                </div>

                {/* Quick Border Snap Shortcuts */}
                <div className="pub-control-group pt-1">
                  <label className="text-xs font-bold text-stone-700">Snap to Border</label>
                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    <button
                      type="button"
                      className="pub-btn pub-btn-secondary text-[11px] justify-center"
                      onClick={() =>
                        handleUpdateAdCoords(selectedAd.id, {
                          x: 0,
                          y: 0,
                          width: currentMonth ? getCalendarSheetDimensions(currentMonth).width : 595,
                          height: 75,
                        })
                      }
                    >
                      📌 Top Border
                    </button>
                    <button
                      type="button"
                      className="pub-btn pub-btn-secondary text-[11px] justify-center"
                      onClick={() =>
                        handleUpdateAdCoords(selectedAd.id, {
                          x: 450,
                          y: 140,
                          width: 145,
                          height: 220,
                        })
                      }
                    >
                      📑 Right Border
                    </button>
                    <button
                      type="button"
                      className="pub-btn pub-btn-secondary text-[11px] justify-center"
                      onClick={() =>
                        handleUpdateAdCoords(selectedAd.id, {
                          x: 0,
                          y: 670,
                          width: currentMonth ? getCalendarSheetDimensions(currentMonth).width : 595,
                          height: 172,
                        })
                      }
                    >
                      🔻 Bottom Border
                    </button>
                    <button
                      type="button"
                      className="pub-btn pub-btn-secondary text-[11px] justify-center"
                      onClick={() =>
                        handleUpdateAdCoords(selectedAd.id, {
                          x: 75,
                          y: 220,
                          width: 115,
                          height: 90,
                        })
                      }
                    >
                      🔲 Date Cell Slot
                    </button>
                  </div>
                </div>

                {/* Manual Coords Inputs */}
                <div className="pub-control-group pt-1">
                  <label className="text-xs font-bold text-stone-700">
                    Dimensions (inches at 96 dpi)
                  </label>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-[10px] text-stone-500 block">Width (in)</span>
                      <input
                        type="number"
                        min="0.42"
                        step="0.01"
                        className="pub-input text-xs"
                        value={pxToInches(selectedAd.width)}
                        onChange={(e) =>
                          handleUpdateAdCoords(selectedAd.id, {
                            x: selectedAd.x,
                            y: selectedAd.y,
                            width: Math.max(40, inchesToPx(parseFloat(e.target.value) || 0)),
                            height: selectedAd.height,
                          })
                        }
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-stone-500 block">Height (in)</span>
                      <input
                        type="number"
                        min="0.31"
                        step="0.01"
                        className="pub-input text-xs"
                        value={pxToInches(selectedAd.height)}
                        onChange={(e) =>
                          handleUpdateAdCoords(selectedAd.id, {
                            x: selectedAd.x,
                            y: selectedAd.y,
                            width: selectedAd.width,
                            height: Math.max(30, inchesToPx(parseFloat(e.target.value) || 0)),
                          })
                        }
                      />
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="pt-2 border-t border-stone-200 flex items-center justify-between">
                  <button
                    type="button"
                    className="pub-btn pub-btn-danger text-xs flex items-center gap-1.5"
                    onClick={() => handleDeleteAd(selectedAd.id)}
                  >
                    <Trash2 size={13} /> Delete Ad
                  </button>
                  <button
                    type="button"
                    className="pub-btn pub-btn-secondary text-xs"
                    onClick={() => setSelectedAdId(null)}
                  >
                    Deselect
                  </button>
                </div>
              </>
            ) : inspectorTab === 'ads' ? (
              /* TAB 1: ADS ON THIS MONTH */
              <div className="space-y-4">
                {/* Place New Ad Quick Action */}
                <div className="space-y-2 bg-stone-50 p-3 rounded-xl border border-stone-200">
                  <span className="text-[11px] font-black uppercase tracking-wider text-stone-700 block">
                    Add Sponsor Ad
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      className="pub-btn pub-btn-secondary text-xs py-1.5 justify-center hover:border-amber-400 hover:text-amber-900"
                      onClick={() => handleAddPresetAd('top_banner', 'outer')}
                    >
                      Top Border
                    </button>
                    <button
                      type="button"
                      className="pub-btn pub-btn-secondary text-xs py-1.5 justify-center hover:border-amber-400 hover:text-amber-900"
                      onClick={() => handleAddPresetAd('bottom_strip', 'outer')}
                    >
                      Bottom Border
                    </button>
                    <button
                      type="button"
                      className="pub-btn pub-btn-secondary text-xs py-1.5 justify-center hover:border-amber-400 hover:text-amber-900"
                      onClick={() => handleAddPresetAd('right_column', 'outer')}
                    >
                      Right Column
                    </button>
                    <button
                      type="button"
                      className="pub-btn pub-btn-secondary text-xs py-1.5 justify-center hover:border-blue-400 hover:text-blue-900"
                      onClick={() => handleAddPresetAd('empty_cell', 'inner')}
                    >
                      Empty Date Cell
                    </button>
                    <button
                      type="button"
                      className="pub-btn pub-btn-secondary text-xs py-1.5 justify-center hover:border-blue-400 hover:text-blue-900"
                      onClick={() => handleAddPresetAd('custom', 'inner')}
                    >
                      + Free Box
                    </button>
                  </div>
                  <p className="text-[10px] text-stone-500">
                    Add multiple ads to a border; slots arrange without overlapping and can be selected individually.
                  </p>
                  <button
                    type="button"
                    className="pub-btn pub-btn-primary w-full justify-center text-xs"
                    onClick={handleSyncAdsAcrossMonths}
                    disabled={!currentMonth?.ads.some(
                      (ad) => ad.zone === 'outer' && ad.placementType !== 'left_column'
                    )}
                    title="Copy only outer-border ads, positions, and border settings to all 12 months"
                  >
                    <Layers size={13} /> Sync Outer Border Ads to All 12 Months
                  </button>
                  <p className="text-[10px] text-stone-500">
                    Date-cell ads stay unique unless you sync one from its inspector. Border sync replaces only other months' outer ads and border sizes.
                  </p>
                </div>

                {/* List of placed ads */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-stone-700">
                      Placed Ads ({currentMonth?.ads.length || 0})
                    </span>
                    <span className="text-[10px] text-stone-400">Click to edit</span>
                  </div>

                  {currentMonth?.ads.length === 0 ? (
                    <div className="text-xs text-stone-400 py-6 text-center bg-stone-50 rounded-xl border border-dashed border-stone-200 space-y-1">
                      <div className="font-semibold text-stone-600">No ads on this month</div>
                      <div className="text-[11px]">Click any preset above or the bottom dock to place an ad</div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {currentMonth?.ads.map((ad, idx) => {
                        const img = (ad.images && ad.images.length > 0) ? ad.images[0] : ad.imageUrl;
                        return (
                          <div
                            key={ad.id}
                            onClick={() => setSelectedAdId(ad.id)}
                            className="flex items-center justify-between p-2 rounded-xl border border-stone-200 hover:border-red-500 hover:bg-red-50/20 cursor-pointer text-xs transition-colors group bg-white shadow-2xs"
                          >
                            <div className="flex items-center gap-2.5 truncate">
                              <div className="w-8 h-8 rounded-lg bg-stone-100 border border-stone-200 flex items-center justify-center overflow-hidden shrink-0">
                                {img ? (
                                  <img src={img} alt="" className="w-full h-full object-cover" />
                                ) : (
                                  <span className="font-bold text-[10px] text-stone-400">#{idx + 1}</span>
                                )}
                              </div>
                              <div className="truncate">
                                <span className="font-bold text-stone-900 block truncate">
                                  {ad.label || `Sponsor Ad #${idx + 1}`}
                                </span>
                                <span className="text-[10px] text-stone-400 uppercase font-semibold">
                                  {ad.placementType === 'left_column'
                                    ? 'Hidden (left column removed)'
                                    : ad.zone === 'outer'
                                      ? `Border (${ad.placementType || 'side'})`
                                      : 'Inside Calendar'}
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              className="text-stone-300 hover:text-red-600 p-1 rounded transition-colors"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteAd(ad.id);
                              }}
                              title="Delete ad"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* TAB 2: PAGE & BORDERS */
              <div className="space-y-4">
                {/* Month Background Settings */}
                <div className="space-y-2">
                  <label className="text-xs font-bold text-stone-700 block">
                    Month Calendar Background
                  </label>

                  {currentMonth?.backgroundImageUrl ? (
                    <div className="p-3 bg-stone-50 rounded-xl border border-stone-200 space-y-2">
                      <div className="h-28 bg-white rounded-lg border border-stone-200 overflow-hidden flex items-center justify-center">
                        <img
                          src={currentMonth.backgroundImageUrl}
                          alt="Month Background"
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                      <div className="flex gap-2">
                        <label className="pub-btn pub-btn-secondary flex-1 text-center cursor-pointer text-xs justify-center font-semibold">
                          <Upload size={13} /> Replace
                          <input
                            type="file"
                            accept="image/*,.pdf"
                            className="hidden"
                            onChange={handleUploadMonthBackground}
                          />
                        </label>
                        <button
                          type="button"
                          className="pub-btn pub-btn-danger text-xs px-2.5"
                          onClick={() =>
                            updateCurrentMonth((m) => ({
                              ...m,
                              backgroundImageUrl: '',
                            }))
                          }
                          title="Remove Background"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center gap-2 p-5 border-2 border-dashed border-stone-300 hover:border-red-600 rounded-xl cursor-pointer bg-stone-50 hover:bg-red-50/20 text-xs font-semibold text-stone-700 transition-colors text-center">
                      <Upload size={18} className="text-red-600" />
                      <span>Upload Page (PDF or Image)</span>
                      <span className="text-[10px] text-stone-400">PNG, JPG, or PDF page</span>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        className="hidden"
                        onChange={handleUploadMonthBackground}
                      />
                    </label>
                  )}
                </div>

                {/* Shared Outer Border Settings */}
                <div className="space-y-3 pt-3 border-t border-stone-200">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-stone-800 block">
                      Border & Ad Margins
                    </label>
                    <span className="text-[10px] bg-red-50 text-red-700 px-1.5 py-0.5 rounded font-extrabold border border-red-200">
                      Poster Frame
                    </span>
                  </div>

                  {/* Border Enable/Disable Checkboxes */}
                  <div className="bg-stone-50 p-2.5 rounded-xl border border-stone-200 space-y-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-stone-500 block">
                      Active Ad Borders:
                    </span>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer font-semibold text-stone-800">
                        <input
                          type="checkbox"
                          checked={
                            currentMonth?.showRightBorder ??
                            (currentMonth?.outerBorderWidth === undefined || currentMonth.outerBorderWidth > 0)
                          }
                          onChange={(e) => {
                            const checked = e.target.checked;
                            updateCurrentMonth((m) => ({
                              ...m,
                              showRightBorder: checked,
                              outerBorderWidth: checked ? (m.outerBorderWidth || 160) : m.outerBorderWidth,
                            }));
                          }}
                          className="rounded accent-red-600 w-3.5 h-3.5 cursor-pointer"
                        />
                        <span>Right Column</span>
                      </label>

                      <label className="flex items-center gap-2 cursor-pointer font-semibold text-stone-800">
                        <input
                          type="checkbox"
                          checked={
                            currentMonth?.showTopBorder ??
                            (currentMonth?.outerBorderHeight === undefined || currentMonth.outerBorderHeight > 0)
                          }
                          onChange={(e) => {
                            const checked = e.target.checked;
                            updateCurrentMonth((m) => ({
                              ...m,
                              showTopBorder: checked,
                              outerBorderHeight: checked ? (m.outerBorderHeight || 80) : m.outerBorderHeight,
                            }));
                          }}
                          className="rounded accent-red-600 w-3.5 h-3.5 cursor-pointer"
                        />
                        <span>Top Ad Strip</span>
                      </label>

                      <label className="flex items-center gap-2 cursor-pointer font-semibold text-stone-800">
                        <input
                          type="checkbox"
                          checked={
                            currentMonth?.showBottomBorder ??
                            (currentMonth?.outerBorderHeight === undefined || currentMonth.outerBorderHeight > 0)
                          }
                          onChange={(e) => {
                            const checked = e.target.checked;
                            updateCurrentMonth((m) => ({
                              ...m,
                              showBottomBorder: checked,
                              outerBorderHeight: checked ? (m.outerBorderHeight || 80) : m.outerBorderHeight,
                            }));
                          }}
                          className="rounded accent-red-600 w-3.5 h-3.5 cursor-pointer"
                        />
                        <span>Bottom Ad Strip</span>
                      </label>
                    </div>
                  </div>

                  {/* Sliding Bar: Right Column Width */}
                  <div className="space-y-1.5 bg-stone-50 p-2.5 rounded-xl border border-stone-200">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-stone-800">
                        Right Column Width
                      </span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="0.42"
                          max="4.17"
                          step="0.05"
                          className="w-16 px-1.5 py-0.5 text-xs text-right font-mono font-bold bg-white border border-stone-300 rounded"
                          value={pxToInches(currentMonth?.outerBorderWidth ?? 160)}
                          onChange={(e) => {
                            const val = Math.max(1, inchesToPx(parseFloat(e.target.value) || 0));
                            updateCurrentMonth((m) => ({ ...m, outerBorderWidth: val }));
                          }}
                        />
                        <span className="text-xs text-stone-500 font-bold">in</span>
                      </div>
                    </div>

                    <input
                      type="range"
                      min="0.63"
                      max="3.75"
                      step="0.05"
                      className="w-full range-slider-red cursor-pointer"
                      style={{ accentColor: '#dc2626' }}
                      value={pxToInches(currentMonth?.outerBorderWidth ?? 160)}
                      onChange={(e) => {
                        const val = inchesToPx(parseFloat(e.target.value));
                        updateCurrentMonth((m) => ({
                          ...m,
                          outerBorderWidth: val,
                          showRightBorder: true,
                        }));
                      }}
                    />

                    {/* Quick Width Buttons */}
                    <div className="grid grid-cols-4 gap-1 pt-1">
                      {[120, 160, 220, 300].map((w) => (
                        <button
                          key={w}
                          type="button"
                          className={`py-0.5 px-1 text-[10px] font-bold rounded border transition-colors cursor-pointer ${
                            (currentMonth?.outerBorderWidth ?? 160) === w
                              ? 'bg-red-600 text-white border-red-600'
                              : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                          }`}
                          onClick={() =>
                            updateCurrentMonth((m) => ({
                              ...m,
                              outerBorderWidth: w,
                              showLeftBorder: false,
                              showRightBorder: true,
                            }))
                          }
                        >
                          {formatInches(w)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Sliding Bar: Top / Bottom Strips Height */}
                  <div className="space-y-1.5 bg-stone-50 p-2.5 rounded-xl border border-stone-200">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-stone-800">
                        Top & Bottom Strips Height
                      </span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="0.21"
                          max="2.60"
                          step="0.05"
                          className="w-16 px-1.5 py-0.5 text-xs text-right font-mono font-bold bg-white border border-stone-300 rounded"
                          value={pxToInches(currentMonth?.outerBorderHeight ?? 80)}
                          onChange={(e) => {
                            const val = Math.max(1, inchesToPx(parseFloat(e.target.value) || 0));
                            updateCurrentMonth((m) => ({ ...m, outerBorderHeight: val }));
                          }}
                        />
                        <span className="text-xs text-stone-500 font-bold">in</span>
                      </div>
                    </div>

                    <input
                      type="range"
                      min="0.42"
                      max="2.29"
                      step="0.05"
                      className="w-full range-slider-red cursor-pointer"
                      style={{ accentColor: '#dc2626' }}
                      value={pxToInches(currentMonth?.outerBorderHeight ?? 80)}
                      onChange={(e) => {
                        const val = inchesToPx(parseFloat(e.target.value));
                        updateCurrentMonth((m) => ({
                          ...m,
                          outerBorderHeight: val,
                          showTopBorder: true,
                          showBottomBorder: true,
                        }));
                      }}
                    />

                    {/* Quick Height Buttons */}
                    <div className="grid grid-cols-4 gap-1 pt-1">
                      {[60, 80, 110, 150].map((h) => (
                        <button
                          key={h}
                          type="button"
                          className={`py-0.5 px-1 text-[10px] font-bold rounded border transition-colors cursor-pointer ${
                            (currentMonth?.outerBorderHeight ?? 80) === h
                              ? 'bg-red-600 text-white border-red-600'
                              : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                          }`}
                          onClick={() =>
                            updateCurrentMonth((m) => ({
                              ...m,
                              outerBorderHeight: h,
                              showTopBorder: true,
                              showBottomBorder: true,
                            }))
                          }
                        >
                          {formatInches(h)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Quick Presets */}
                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    <button
                      type="button"
                      className="pub-btn pub-btn-secondary text-[11px] justify-center"
                      onClick={() => {
                        updateCurrentMonth((m) => ({
                          ...m,
                          showLeftBorder: false,
                          showRightBorder: true,
                          showTopBorder: false,
                          showBottomBorder: false,
                          outerBorderWidth: 180,
                        }));
                      }}
                      title="White advertisement column on the right side"
                    >
                      Right Column
                    </button>
                    <button
                      type="button"
                      className="pub-btn pub-btn-secondary text-[11px] justify-center"
                      onClick={() => {
                        updateCurrentMonth((m) => ({
                          ...m,
                          showLeftBorder: false,
                          showRightBorder: true,
                          showTopBorder: true,
                          showBottomBorder: true,
                          outerBorderWidth: 160,
                          outerBorderHeight: 80,
                        }));
                      }}
                      title="Poster frame with a right column and top/bottom strips"
                    >
                      Full Frame
                    </button>
                    <button
                      type="button"
                      className="pub-btn pub-btn-secondary text-[11px] justify-center"
                      onClick={() => {
                        updateCurrentMonth((m) => ({
                          ...m,
                          showLeftBorder: false,
                          showRightBorder: false,
                          showTopBorder: true,
                          showBottomBorder: true,
                          outerBorderHeight: 90,
                        }));
                      }}
                      title="Top and bottom banner strips only"
                    >
                      Top & Bottom
                    </button>
                    <button
                      type="button"
                      className="pub-btn pub-btn-secondary text-[11px] justify-center"
                      onClick={() => {
                        updateCurrentMonth((m) => ({
                          ...m,
                          showLeftBorder: false,
                          showRightBorder: false,
                          showTopBorder: false,
                          showBottomBorder: false,
                        }));
                      }}
                      title="No outer border margins (calendar page only)"
                    >
                      Disable Borders
                    </button>
                  </div>

                  <p className="text-[11px] text-stone-500 text-center">
                    Border settings are shared across all 12 months. Month artwork stays independent.
                  </p>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>


      {/* ========================================================
          HIDDEN STAGING ELEMENT FOR HIGH-RESOLUTION PDF / PNG EXPORT
          ======================================================== */}
      <div
        id="calendar-export-stage-container"
        ref={stagingContainerRef}
        style={{
          position: 'fixed',
          left: 0,
          top: 0,
          width: 595,
          height: 842,
          pointerEvents: 'none',
          zIndex: 40,
          opacity: stagingMonth ? 1 : 0,
          visibility: stagingMonth ? 'visible' : 'hidden',
          backgroundColor: '#ffffff',
        }}
      >
        {stagingMonth && (
          <CalendarSheet
            id="calendar-export-stage-sheet"
            month={stagingMonth}
            scale={1}
            interactive={false}
          />
        )}
      </div>

      {isExportPreviewOpen && activeCalendar && previewMonth && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[100000] flex items-center justify-center p-3 sm:p-6"
          onClick={() => setIsExportPreviewOpen(false)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="calendar-export-preview-title"
            className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-5xl max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col overflow-hidden"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="flex items-start justify-between gap-4 p-4 sm:p-5 border-b border-stone-200">
              <div>
                <h2 id="calendar-export-preview-title" className="text-lg font-bold text-stone-900 m-0">
                  Export preview
                </h2>
                <p className="text-xs text-stone-500 mt-1 mb-0">
                  Review a month before downloading. Full calendar PDF includes all 12 months.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsExportPreviewOpen(false)}
                className="p-2 rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-900"
                aria-label="Close export preview"
              >
                <X size={18} />
              </button>
            </header>

            <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-stone-100">
              <button
                type="button"
                onClick={() => setPreviewMonthIndex((index) => Math.max(0, index - 1))}
                disabled={previewMonthIndex === 0}
                className="p-2 rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-50 disabled:opacity-40 disabled:cursor-not-allowed"
                aria-label="Preview previous month"
              >
                <ChevronLeft size={17} />
              </button>
              <select
                value={previewMonthIndex}
                onChange={(event) => setPreviewMonthIndex(Number(event.target.value))}
                className="min-w-36 px-3 py-2 text-sm font-semibold text-stone-800 bg-white border border-stone-300 rounded-lg"
                aria-label="Select month to preview"
              >
                {activeCalendar.months.map((month, index) => (
                  <option key={`${month.monthName}-${index}`} value={index}>
                    {month.monthName}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  setPreviewMonthIndex((index) => Math.min(activeCalendar.months.length - 1, index + 1))
                }
                disabled={previewMonthIndex >= activeCalendar.months.length - 1}
                className="p-2 rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-50 disabled:opacity-40 disabled:cursor-not-allowed"
                aria-label="Preview next month"
              >
                <ChevronRight size={17} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-auto bg-stone-100 p-3 sm:p-5 flex justify-center">
              <div
                className="shrink-0"
                style={{
                  width: previewDimensions.width * previewScale,
                  height: previewDimensions.height * previewScale,
                }}
              >
                <div
                  style={{
                    width: previewDimensions.width,
                    height: previewDimensions.height,
                    transform: `scale(${previewScale})`,
                    transformOrigin: 'top left',
                  }}
                >
                  <CalendarSheet
                    id="calendar-export-preview-sheet"
                    month={previewMonth}
                    scale={1}
                    interactive={false}
                  />
                </div>
              </div>
            </div>

            <footer className="flex flex-wrap items-center justify-end gap-2 p-4 sm:px-5 border-t border-stone-200">
              <button
                type="button"
                onClick={() => {
                  setIsExportPreviewOpen(false);
                  void handleExportMonthPng(previewMonth);
                }}
                className="pub-btn pub-btn-secondary text-xs py-2 px-3"
              >
                <ImageIcon size={14} />
                Export PNG
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsExportPreviewOpen(false);
                  void handleExportMonthPdf(previewMonth);
                }}
                className="pub-btn pub-btn-secondary text-xs py-2 px-3"
              >
                <FileDown size={14} />
                Month PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsExportPreviewOpen(false);
                  void handleExportAll12MonthsPdf();
                }}
                className="pub-btn pub-btn-primary text-xs py-2 px-3"
              >
                <Download size={14} />
                Full 12-Month PDF
              </button>
            </footer>
          </section>
        </div>
      )}

      {/* ========================================================
          EXPORT / EXTRACTION PROGRESS MODAL
          ======================================================== */}
      {(isExporting || isExtractingPdf) && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100000] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full text-center space-y-4 border border-stone-200">
            <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto animate-spin">
              <RefreshCw size={24} />
            </div>
            <div>
              <h3 className="text-base font-bold text-stone-900 m-0">
                {isExtractingPdf ? 'Processing PDF' : 'Generating Export'}
              </h3>
              <p className="text-xs text-stone-500 mt-1">
                {isExtractingPdf
                  ? pdfExtractionStatus || 'Please wait while pages are being extracted...'
                  : exportProgress?.status || 'Please wait...'}
              </p>
            </div>
            {exportProgress && exportProgress.total > 1 && (
              <div className="w-full bg-stone-200 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-red-600 h-2 transition-all duration-300"
                  style={{
                    width: `${Math.round((exportProgress.current / exportProgress.total) * 100)}%`,
                  }}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================
          CALENDAR LIST / PREVIOUS CALENDARS MODAL
          ======================================================== */}
      <CalendarListModal
        isOpen={isListModalOpen}
        onClose={() => setIsListModalOpen(false)}
        calendars={calendars}
        activeCalendarId={activeCalendar?.id || null}
        onSelectCalendar={(cal) => {
          setActiveCalendar(cal);
          setActiveMonthIndex(0);
          setSelectedAdId(null);
        }}
        onCopyPublicLink={handleCopyPublicCalendarLink}
        onOpenPublicLink={handleOpenPublicCalendar}
        onCreateNew={handleCreateNewCalendar}
        onDuplicate={handleDuplicateCalendar}
        onDelete={handleDeleteCalendar}
      />
    </div>
  );
};
