import { redirect } from "next/navigation";
import { AccountShell } from "@/components/account/AccountShell";
import { PhotoForm } from "@/components/account/PhotoForm";
import { Panel } from "@/components/admin/AdminUi";
import { formatDate } from "@/components/admin/format";
import { PersonAvatar } from "@/components/admin/PersonAvatar";
import { OwnContactForm } from "@/components/registration/OwnContactForm";
import { getSession } from "@/lib/auth";
import { isUnder18 } from "@/lib/members/age";
import { photoSource } from "@/lib/members/photo";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function PersonalProfilePage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const person = await prisma.person.findUnique({ where: { id: session.personId }, select: { firstName: true, lastName: true, birthDate: true, phone: true, email: true, addressLine: true, addressCity: true, addressPostalCode: true, photo: { select: { image: true } } } });
  if (!person) redirect("/espace");
  return (
    <AccountShell session={session} current="/espace/profil" title={`${person.firstName} ${person.lastName}`} intro={`Date de naissance : ${formatDate(person.birthDate)}. Le nom et la date de naissance sont corrigés par votre paroisse.`}>
      <Panel id="photo" title="Ma photo">
        <div className="flex flex-col gap-5 sm:flex-row sm:gap-7">
          <PersonAvatar size="lg" firstName={person.firstName} lastName={person.lastName} photo={photoSource(person.photo?.image)} />
          <div className="min-w-0 flex-1"><PhotoForm hasPhoto={Boolean(person.photo)} minor={isUnder18(person.birthDate)} /></div>
        </div>
      </Panel>
      <Panel id="coordonnees" title="Mes coordonnées" intro="Elles servent à vous joindre. Elles ne sont jamais publiées." shape="b">
        <OwnContactForm phone={person.phone} email={person.email} addressLine={person.addressLine} addressCity={person.addressCity} addressPostalCode={person.addressPostalCode} />
      </Panel>
    </AccountShell>
  );
}
