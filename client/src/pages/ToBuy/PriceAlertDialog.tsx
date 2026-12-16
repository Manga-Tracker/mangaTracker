// A volume's price alert, asked for: inside the app (the Android app runs
// this site, and its alerts arrive there) the price form; on the website, a
// pointer to the app, where alerts arrive (GetAppModal)
import { inApp } from "../../lib/inApp";
import GetAppModal from "./GetAppModal";
import PriceAlertModal from "./PriceAlertModal";

export default function PriceAlertDialog(props: {
  isbn13: string;
  name: string;
  alertCents: number | null;
  bestCents: number | null;
  onClose: (said: string | null) => void;
}) {
  if (inApp()) return <PriceAlertModal {...props} />;
  return (
    <GetAppModal
      name={props.name}
      alertCents={props.alertCents}
      onClose={() => props.onClose(null)}
    />
  );
}
