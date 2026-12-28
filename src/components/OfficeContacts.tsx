import { OFFICE_CONTACTS } from '../data/office';
export function OfficeContacts({ footer = false }: { footer?: boolean }) {
  return <div className="space-y-2">{OFFICE_CONTACTS.map(contact => (
    <p key={contact.phone} className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {!footer && <span>{contact.name}:</span>}
      <a href={`tel:${contact.phone}`} dir="ltr" className={`font-semibold tabular-nums hover:underline ${footer ? 'text-[#D4AF37]' : 'text-[#007E7A]'}`}>{contact.display}</a>
    </p>
  ))}</div>;
}
