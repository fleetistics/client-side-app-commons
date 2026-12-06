import {
  Bike,
  CarFront,
  Footprints,
  Helicopter,
  Motorbike,
  Navigation,
  PawPrint,
  Sailboat,
  Scooter,
  ShieldCheck,
  Tractor,
  Truck,
  VenetianMask,
  type LucideIcon,
} from '@/components/ui/icons';
import { UserOnMapIcon } from '@/client-side.Commons/dataLayer/model/map/user-on-map-icons';

export type UserOnMapIconName =
  | 'Navigation'
  | 'Tractor'
  | 'Truck'
  | 'Bike'
  | 'Sailboat'
  | 'CarFront'
  | 'Footprints'
  | 'Helicopter'
  | 'PawPrint'
  | 'Motorbike'
  | 'Scooter'
  | 'ShieldCheck'
  | 'VenetianMask';

// stored server-side icon number (TeamMemberUser.IconKey) -> lucide icon name
const ICON_NAMES: Record<UserOnMapIcon, UserOnMapIconName> = {
  [UserOnMapIcon.Default]: 'Navigation',
  [UserOnMapIcon.Atv]: 'Tractor',
  [UserOnMapIcon.Bearcat]: 'Truck',
  [UserOnMapIcon.Bike]: 'Bike',
  [UserOnMapIcon.Boat]: 'Sailboat',
  [UserOnMapIcon.Cruiser]: 'CarFront',
  [UserOnMapIcon.Foot]: 'Footprints',
  [UserOnMapIcon.Helicopter]: 'Helicopter',
  [UserOnMapIcon.K9]: 'PawPrint',
  [UserOnMapIcon.Motorcycle]: 'Motorbike',
  [UserOnMapIcon.Segway]: 'Scooter',
  [UserOnMapIcon.Swat]: 'ShieldCheck',
  [UserOnMapIcon.Undercover]: 'VenetianMask',
};

const ICON_COMPONENTS: Record<UserOnMapIconName, LucideIcon> = {
  Navigation,
  Tractor,
  Truck,
  Bike,
  Sailboat,
  CarFront,
  Footprints,
  Helicopter,
  PawPrint,
  Motorbike,
  Scooter,
  ShieldCheck,
  VenetianMask,
};

/** Converts a stored icon number to a lucide icon name; unknown / unset falls back to Default. */
export function getUserOnMapIconName(icon?: number | null): UserOnMapIconName {
  return ICON_NAMES[(icon ?? UserOnMapIcon.Default) as UserOnMapIcon] ?? ICON_NAMES[UserOnMapIcon.Default];
}

/** Converts a stored icon number to the lucide icon component. */
export function getUserOnMapIcon(icon?: number | null): LucideIcon {
  return ICON_COMPONENTS[getUserOnMapIconName(icon)];
}
