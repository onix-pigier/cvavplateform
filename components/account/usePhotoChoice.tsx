"use client";

import { useEffect, useRef, useState } from "react";

const toBlob = (canvas: HTMLCanvasElement, quality: number) => new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("PHOTO")), "image/jpeg", quality));

/** Réduite sur l'appareil : quelques centaines de Ko à envoyer au lieu de plusieurs Mo. Une action serveur refuse plus de 1 Mo. */
async function shrink(file: File, square: boolean): Promise<Blob> {
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  if (square) {
    const side = Math.min(image.width, image.height);
    canvas.width = canvas.height = 640;
    // En hauteur, on garde plutôt le haut : c'est là qu'est le visage.
    context.drawImage(image, (image.width - side) / 2, (image.height - side) / 4, side, side, 0, 0, 640, 640);
  } else {
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
  }
  image.close();
  const blob = await toBlob(canvas, 0.86);
  return blob.size > 900_000 ? toBlob(canvas, 0.6) : blob;
}

/** Choix d'une photo : champ caché, aperçu, et image réduite à joindre au formulaire. */
export function usePhotoChoice({ id, square, label }: { id: string; square: boolean; label: string }) {
  const [choice, setChoice] = useState<{ blob: Blob; url: string } | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const url = choice?.url;
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  return {
    url,
    error: unreadable ? "Cette image ne s’ouvre pas. Choisissez une photo JPEG, PNG ou WebP." : undefined,
    open: () => input.current?.click(),
    clear: () => setChoice(null),
    attach: (data: FormData) => { if (choice) data.set("photo", choice.blob, "photo.jpg"); return data; },
    field: <input ref={input} id={id} type="file" accept="image/jpeg,image/png,image/webp" aria-label={label} className="sr-only" tabIndex={-1} onChange={async (event) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;
      try {
        const blob = await shrink(file, square);
        setUnreadable(false);
        setChoice({ blob, url: URL.createObjectURL(blob) });
      } catch {
        setChoice(null);
        setUnreadable(true);
      }
    }} />,
  };
}
