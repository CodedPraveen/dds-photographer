"use client";
import { BarChart3, Database, FileText, Info, ShieldCheck } from "lucide-react";
const icons = { database: Database, info: Info, chart: BarChart3, document: FileText, shield: ShieldCheck };
export function AdminPageIcon({ name, size = 34 }) { const Icon = icons[name]; return Icon ? <Icon size={size} /> : null; }
