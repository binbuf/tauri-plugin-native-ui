import "../components/widgets/widgets.css";
import { useEffect, useState, type ReactElement } from "react";
import {
  iconNames,
  resolve,
  spriteIdOf,
  type IconPlatform,
} from "@native-ui/icons";
import { Icon } from "@native-ui/icons/react";
import { ButtonsCard, IconButtonCard } from "../components/widgets/Buttons";
import {
  TextInputCard,
  TextareaCard,
  NumberInputCard,
  SearchInputCard,
  PasswordInputCard,
} from "../components/widgets/Inputs";
import {
  CheckboxCard,
  RadioCard,
  SwitchCard,
  SliderCard,
  SelectCard,
  ComboboxCard,
} from "../components/widgets/Selection";
import {
  BadgeCard,
  TagCard,
  AvatarCard,
  ProgressCard,
  SpinnerCard,
  SkeletonCard,
} from "../components/widgets/Display";
import {
  AlertCard,
  ToastCard,
  TooltipCard,
  EmptyStateCard,
} from "../components/widgets/Feedback";
import {
  CardWidgetCard,
  AccordionCard,
  TabsCard,
  SegmentedCard,
  BreadcrumbsCard,
  PaginationCard,
} from "../components/widgets/Containers";
import {
  ModalCard,
  PopoverCard,
  DropdownCard,
  DrawerCard,
} from "../components/widgets/Overlays";
import { PageHeader } from "../components/PageHeader";

interface WidgetEntry {
  id: string;
  label: string;
  Component: () => ReactElement;
}

interface Category {
  id: string;
  label: string;
  widgets: WidgetEntry[];
}

const CATEGORIES: Category[] = [
  {
    id: "icons",
    label: "Icons",
    widgets: [{ id: "icons-grid", label: "Icon gallery", Component: IconsCard }],
  },
  {
    id: "inputs",
    label: "Inputs & Editing",
    widgets: [
      { id: "buttons", label: "Buttons", Component: ButtonsCard },
      { id: "icon-button", label: "Icon button", Component: IconButtonCard },
      { id: "text-input", label: "Text input", Component: TextInputCard },
      { id: "textarea", label: "Textarea", Component: TextareaCard },
      { id: "number-input", label: "Number input", Component: NumberInputCard },
      { id: "search-input", label: "Search input", Component: SearchInputCard },
      { id: "password-input", label: "Password input", Component: PasswordInputCard },
      { id: "combobox", label: "Combobox", Component: ComboboxCard },
      { id: "select", label: "Select", Component: SelectCard },
      { id: "checkbox", label: "Checkbox", Component: CheckboxCard },
      { id: "radio", label: "Radio", Component: RadioCard },
      { id: "switch", label: "Switch", Component: SwitchCard },
      { id: "slider", label: "Slider", Component: SliderCard },
    ],
  },
  {
    id: "display",
    label: "Display & Status",
    widgets: [
      { id: "badge", label: "Badge", Component: BadgeCard },
      { id: "tag", label: "Tag", Component: TagCard },
      { id: "avatar", label: "Avatar", Component: AvatarCard },
      { id: "progress", label: "Progress", Component: ProgressCard },
      { id: "spinner", label: "Spinner", Component: SpinnerCard },
      { id: "skeleton", label: "Skeleton", Component: SkeletonCard },
      { id: "alert", label: "Alert", Component: AlertCard },
      { id: "toast", label: "Toast", Component: ToastCard },
      { id: "tooltip", label: "Tooltip", Component: TooltipCard },
      { id: "empty-state", label: "Empty state", Component: EmptyStateCard },
    ],
  },
  {
    id: "containers",
    label: "Containers & Navigation",
    widgets: [
      { id: "card", label: "Card", Component: CardWidgetCard },
      { id: "accordion", label: "Accordion", Component: AccordionCard },
      { id: "tabs", label: "Tabs", Component: TabsCard },
      { id: "segmented", label: "Segmented", Component: SegmentedCard },
      { id: "breadcrumbs", label: "Breadcrumbs", Component: BreadcrumbsCard },
      { id: "pagination", label: "Pagination", Component: PaginationCard },
      { id: "modal", label: "Modal", Component: ModalCard },
      { id: "popover", label: "Popover", Component: PopoverCard },
      { id: "dropdown", label: "Dropdown", Component: DropdownCard },
      { id: "drawer", label: "Drawer", Component: DrawerCard },
    ],
  },
];

function detectPlatformAttr(): IconPlatform {
  const raw = document.documentElement.dataset.platform;
  if (raw === "macos") return "mac";
  if (raw === "windows") return "win";
  if (raw === "linux") return "linux";
  return "generic";
}

/** Filter the icon registry to only names that actually render visibly on
 * the current platform: sprite-backed (always paint) and font-backed
 * (paint when the OS font is installed). Peer-dep-only entries return an
 * empty SVG today — hide them so the gallery looks complete. */
function visibleIconNames(): string[] {
  const platform = detectPlatformAttr();
  return iconNames().filter((name) => {
    try {
      const r = resolve(name, platform);
      if (r.kind === "font") return true;
      return spriteIdOf(r.source) !== null;
    } catch {
      return false;
    }
  });
}

function IconsCard(): ReactElement {
  const [names, setNames] = useState<string[]>(() => visibleIconNames());
  // Re-filter once the doc is ready (font detection caches lazily and the
  // initial render may run before the system font check has resolved).
  useEffect(() => {
    setNames(visibleIconNames());
  }, []);
  return (
    <div className="w-card">
      <p className="w-card-note">
        {names.length} icons render natively on this platform from{" "}
        <code>@native-ui/icons</code> — sprite-backed essentials plus the OS
        font set when present.
      </p>
      <div className="icon-grid">
        {names.map((name) => (
          <div key={name} className="icon-item" data-nui-icon-cell>
            <Icon name={name} size={24} />
            <span>{name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const SUBTITLES: Record<string, string> = {
  icons: "Platform-adaptive icon set rendered from sprites + system fonts",
  inputs: "Buttons, fields, and selection controls",
  display: "Status, progress, and feedback surfaces",
  containers: "Layout, navigation, and overlay scaffolding",
};

export function PrimitiveCategory({ categoryId }: { categoryId: string }) {
  const category = CATEGORIES.find((c) => c.id === categoryId);
  if (!category) {
    return (
      <div className="page">
        <PageHeader title="Unknown category" subtitle={categoryId} />
      </div>
    );
  }
  return (
    <div className="page">
      <PageHeader
        title={category.label}
        subtitle={SUBTITLES[category.id] ?? ""}
      />
      <section
        className="w-section"
        aria-labelledby={`widget-cat-${category.id}`}
      >
        {category.widgets.map(({ id, Component }) => (
          <div key={id} id={`widget-${id}`} className="widget-anchor">
            <Component />
          </div>
        ))}
      </section>
    </div>
  );
}

export default PrimitiveCategory;
