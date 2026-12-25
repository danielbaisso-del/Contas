import { useCallback, useEffect, useMemo, useState } from "react";
import { DEFAULT_WORK_SETTINGS, type WorkDay, type WorkSettings } from "@/domain/workday";
import { errorMessage } from "@/lib/utils";
import { loadWork, type WorkAdjustments, type WorkPhoto } from "@/services/workdays";

export interface WorkState {
  loading: boolean;
  error: string | null;
  days: Map<string, WorkDay>;
  photos: WorkPhoto[];
  settings: WorkSettings;
  adjustments: WorkAdjustments;
  reload: () => Promise<void>;
  putDays: (days: WorkDay[]) => void;
  dropDay: (workOn: string) => void;
  putAdjustment: (month: string, cents: number) => void;
  putPhoto: (photo: WorkPhoto) => void;
  dropPhoto: (id: string) => void;
}

export function useWork(): WorkState {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [days, setDays] = useState<Map<string, WorkDay>>(new Map());
  const [photos, setPhotos] = useState<WorkPhoto[]>([]);
  const [adjustments, setAdjustments] = useState<WorkAdjustments>({});
  const [settings, setSettings] = useState<WorkSettings | null>(null);

  const reload = useCallback(async () => {
    try {
      const data = await loadWork();
      setDays(new Map(data.days.map((day) => [day.workOn, day])));
      setPhotos(data.photos);
      setSettings(data.settings);
      setAdjustments(data.adjustments);
      setError(null);
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return useMemo(() => ({
    loading,
    error,
    days,
    photos,
    settings: settings ?? DEFAULT_WORK_SETTINGS,
    adjustments,
    reload,
    putDays: (items) => setDays((current) => new Map([...current, ...items.map((day) => [day.workOn, day] as const)])),
    dropDay: (workOn) => setDays((current) => new Map([...current].filter(([key]) => key !== workOn))),
    putAdjustment: (month, cents) => setAdjustments((current) => ({ ...current, [month]: cents })),
    putPhoto: (photo) => setPhotos((current) => [...current, photo]),
    dropPhoto: (id) => setPhotos((current) => current.filter((photo) => photo.id !== id)),
  }), [loading, error, days, photos, settings, adjustments, reload]);
}
