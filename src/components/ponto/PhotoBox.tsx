import { Camera, Images, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { WorkState } from "@/components/ponto/useWork";
import { Button } from "@/components/ui";
import { useToast } from "@/context/ToastContext";
import { formatDateBR } from "@/lib/dates";
import { errorMessage } from "@/lib/utils";
import { addWorkPhoto, deleteWorkPhoto, photoUrls } from "@/services/workdays";

export function PhotoBox({ workOn, work }: { workOn: string; work: WorkState }) {
  const toast = useToast();
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const photos = work.photos.filter((photo) => photo.workOn === workOn);
  const open = photos.find((photo) => photo.id === openId);
  const paths = photos.map((photo) => photo.path).join("|");

  useEffect(() => {
    if (!paths) return;
    let active = true;
    photoUrls(paths.split("|"))
      .then((next) => { if (active) setUrls(next); })
      .catch((error) => toast(errorMessage(error), "error"));
    return () => { active = false; };
  }, [paths]);

  async function add(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    let saved = 0;
    try {
      for (const file of Array.from(files)) {
        work.putPhoto(await addWorkPhoto(workOn, file));
        saved += 1;
      }
    } catch (error) {
      toast(errorMessage(error), "error");
    } finally {
      if (saved) toast(saved === 1 ? "Foto guardada." : `${saved} fotos guardadas.`);
      setBusy(false);
      if (camera.current) camera.current.value = "";
      if (gallery.current) gallery.current.value = "";
    }
  }

  async function remove() {
    if (!open) return;
    if (!asking) return setAsking(true);
    setBusy(true);
    try {
      await deleteWorkPhoto(open);
      work.dropPhoto(open.id);
      setOpenId(null);
      toast("Foto apagada.");
    } catch (error) {
      toast(errorMessage(error), "error");
    } finally {
      setAsking(false);
      setBusy(false);
    }
  }

  return (
    <div>
      <h3 className="text-sm font-semibold">Fotos do papel de ponto <span className="font-normal text-muted">(opcional)</span></h3>
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" aria-label="Tirar foto do papel de ponto" onChange={(event) => void add(event.target.files)} />
      <input ref={gallery} type="file" accept="image/*" multiple className="hidden" aria-label="Escolher fotos da galeria" onChange={(event) => void add(event.target.files)} />
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button variant="secondary" loading={busy} onClick={() => camera.current?.click()}><Camera size={18} />Câmera</Button>
        <Button variant="secondary" loading={busy} onClick={() => gallery.current?.click()}><Images size={18} />Galeria</Button>
      </div>
      {photos.length ? (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {photos.map((photo, index) => (
            <button key={photo.id} type="button" onClick={() => { setAsking(false); setOpenId(photo.id === openId ? null : photo.id); }} aria-label={`Ver foto ${index + 1} de ${formatDateBR(workOn)}`} className={`ponto-pop h-20 w-20 shrink-0 overflow-hidden rounded-xl border-2 bg-surface-2 ${photo.id === openId ? "border-accent" : "border-line"}`}>
              {urls[photo.path] ? <img src={urls[photo.path]} alt="" className="h-full w-full object-cover" /> : null}
            </button>
          ))}
        </div>
      ) : null}
      {open && urls[open.path] ? (
        <div className="ponto-in mt-2 space-y-2">
          <a href={urls[open.path]} target="_blank" rel="noreferrer"><img src={urls[open.path]} alt={`Papel de ponto de ${formatDateBR(workOn)}`} className="max-h-[60vh] w-full rounded-2xl border border-line object-contain" /></a>
          <div className="flex justify-between gap-2">
            <Button variant="ghost" onClick={() => setOpenId(null)}><X size={16} />Fechar foto</Button>
            <Button variant={asking ? "danger" : "ghost"} loading={busy} onClick={() => void remove()}><Trash2 size={16} />{asking ? "Toque de novo para apagar" : "Apagar foto"}</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
