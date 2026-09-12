import {
  Brain,
  MessageCircle,
  Moon,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/assistant", label: "Solen", icon: MessageCircle },
  { href: "/memory", label: "Memory", icon: Brain },
  { href: "/dreams", label: "Dreams", icon: Moon },
];

export const SETTINGS_ITEM: NavItem = {
  href: "/settings",
  label: "Settings",
  icon: Settings,
};
