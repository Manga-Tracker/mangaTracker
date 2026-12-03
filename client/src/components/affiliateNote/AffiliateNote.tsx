// The one line said near store links that pay us: the same words on every
// page that has them. The Amazon sentence is the wording the Amazon
// Associates agreement requires, said only when an Amazon link is there
const AFFILIATE_NOTE =
  "Some store links are affiliate links, which help keep Manga Tracker running at no cost to you.";
const AMAZON_NOTE = "As an Amazon Associate I earn from qualifying purchases.";

export default function AffiliateNote({
  amazon = false,
  className = "mt-3 max-w-[62ch] text-[0.78rem] leading-normal text-muted italic",
}: {
  // an Amazon affiliate link is among them
  amazon?: boolean;
  className?: string;
}) {
  return (
    <p className={className}>
      {AFFILIATE_NOTE}
      {amazon && ` ${AMAZON_NOTE}`}
    </p>
  );
}
