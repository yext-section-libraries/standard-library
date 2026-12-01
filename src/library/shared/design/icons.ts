import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle,
  ChevronRight,
  Clock,
  Heart,
  Info,
  Mail,
  MapPin,
  Menu,
  Phone,
  Plus,
  Search,
  Shield,
  Star,
  Users,
  X,
} from "lucide-react";
import {
  FaFacebook,
  FaFacebookF,
  FaInstagram,
  FaLinkedinIn,
  FaPinterest,
  FaTiktok,
  FaYoutube,
} from "react-icons/fa";
import { FaXTwitter } from "react-icons/fa6";

export const designIcons = {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle,
  ChevronRight,
  Clock,
  Facebook: FaFacebookF,
  FacebookCircle: FaFacebook,
  Heart,
  Info,
  Instagram: FaInstagram,
  LinkedIn: FaLinkedinIn,
  Mail,
  MapPin,
  Menu,
  Phone,
  Pinterest: FaPinterest,
  Plus,
  Search,
  Shield,
  Star,
  TikTok: FaTiktok,
  Users,
  X,
  XTwitter: FaXTwitter,
  YouTube: FaYoutube,
};

const iconLabels: Partial<Record<string, string>> = {
  LinkedIn: "LinkedIn",
  TikTok: "TikTok",
  YouTube: "YouTube",
};

export const designIconOptions = Object.keys(designIcons).map((value) => ({
  label: iconLabels[value] ?? value.replace(/([a-z])([A-Z])/g, "$1 $2"),
  value,
}));
