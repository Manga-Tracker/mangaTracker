// A series opened from "Buy a whole series" arrives with its stores showing:
// whoever tapped it there has already said they want to buy it. From anywhere
// else they stay behind "See stores"
import { useLocation } from "react-router";

// what such a link carries
export const SEE_STORES = { seeStores: true };

export const useSeeStores = () => {
  const { state } = useLocation();
  return Boolean((state as { seeStores?: boolean } | null)?.seeStores);
};
