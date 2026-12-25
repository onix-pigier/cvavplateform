import sharp, { type Sharp } from "sharp";

const FORMATS = new Set(["jpeg", "png", "webp"]);

const webp = async (image: Sharp, quality: number) => new Uint8Array(await image.webp({ quality }).toBuffer());

/** Ouvre l'image reçue, remise dans le bon sens ; ses métadonnées (lieu, appareil) ne sont jamais recopiées. Null si ce n'est pas une photo lisible. */
async function reencode<T>(input: Uint8Array, encode: (source: Sharp) => Promise<T>): Promise<T | null> {
  try {
    const source = sharp(input, { limitInputPixels: 40_000_000 });
    const { format } = await source.metadata();
    return format && FORMATS.has(format) ? await encode(source.rotate()) : null;
  } catch {
    return null;
  }
}

/** Portrait : deux carrés, pour la fiche et pour les listes. */
export const encodePhoto = (input: Uint8Array) => reencode(input, async (source) => {
  const [image, thumbnail] = await Promise.all([
    webp(source.clone().resize(480, 480, { fit: "cover" }), 80),
    webp(source.clone().resize(96, 96, { fit: "cover" }), 72),
  ]);
  return { image, thumbnail };
});

/** Photo d'église ou d'équipe : proportions gardées, 1600 px au plus. */
export const encodeWidePhoto = (input: Uint8Array) => reencode(input, (source) => webp(source.resize(1600, 1600, { fit: "inside", withoutEnlargement: true }), 78));

/** Image écrite dans la page elle-même : aucune adresse de photo à protéger, ni à garder en cache. */
export const photoSource = (bytes: Uint8Array | null | undefined) => bytes ? `data:image/webp;base64,${Buffer.from(bytes).toString("base64")}` : null;
