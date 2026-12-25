import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/** Photo publiée par un lieu. Une photo retirée disparaît aussi des navigateurs, en une heure au plus. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const image = await prisma.publicImage.findUnique({ where: { id: (await params).id }, select: { data: true } });
  if (!image) return new Response(null, { status: 404 });
  return new Response(image.data, { headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=3600" } });
}
