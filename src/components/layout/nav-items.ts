import { Brain, Home, MessageCircle, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  available: boolean;
}

/**
 * Primary navigation. Items whose feature is not built yet are shown for
 * orientation but rendered non-clickable — never presented as complete.
 */
export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Home", icon: Home, available: true },
  { href: "/chat", label: "Chat", icon: MessageCircle, available: false },
  { href: "/memory", label: "Memory", icon: Brain, available: false },
];