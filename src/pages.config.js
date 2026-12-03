/**
 * pages.config.js - Page routing configuration
 * 
 * This file is AUTO-GENERATED. Do not add imports or modify PAGES manually.
 * Pages are auto-registered when you create files in the ./pages/ folder.
 * THE ONLY EDITABLE VALUE: mainPage
 */
// Core pages (auto-generated alphabetically)
import Articles from './pages/Articles';
import Calendar from './pages/Calendar';
import Cleaning from './pages/Cleaning';
import DailyAnalysis from './pages/DailyAnalysis';
import Dashboard from './pages/Dashboard';
import DataQuality from './pages/DataQuality';
import Documents from './pages/Documents';
import DrinkMenu from './pages/DrinkMenu';
import Employees from './pages/Employees';
import Events from './pages/Events';
import Incidents from './pages/Incidents';
import Maintenance from './pages/Maintenance';
import MyArea from './pages/MyArea';
import MyShifts from './pages/MyShifts';
import Onboarding from './pages/Onboarding';
import PermissionsNew from './pages/PermissionsNew';
import PriceCalculator from './pages/PriceCalculator';
import QuickList from './pages/QuickList';
import Recipes from './pages/Recipes';
import Restock from './pages/Restock';
import GuestHub from './pages/GuestHub';
import Heute from './pages/Heute';

import Shopping from './pages/Shopping';
import Suppliers from './pages/Suppliers';
import TeamCalendar from './pages/TeamCalendar';
import TeamMeeting from './pages/TeamMeeting';
import TimeTracking from './pages/TimeTracking';
import Todos from './pages/Todos';

import StorageLocationScan from './pages/StorageLocationScan';
import TeamHub from './pages/TeamHub';
import BetriebHub from './pages/BetriebHub';
import Warehouse from './pages/Warehouse';
import Wastage from './pages/Wastage';
import Inventory from './pages/Inventory';
import BusinessCard from './pages/BusinessCard';
import Wusa from './pages/Wusa';

import Display from './pages/Display';
// DisplayManager wurde in Events (TvPlaylistSection) integriert — Route leitet weiter

// Special pages (manual imports — non-standard routing)
import CleaningChecklist from './pages/CleaningChecklist';
import EmployeeProfile from './pages/EmployeeProfile';
import Stationsplan from './pages/Stationsplan';

import __Layout from './Layout.jsx';

// Page categories for layout and navigation
const CORE_PAGES = {
    "Articles": Articles,
    "Calendar": Calendar,
    "Cleaning": Cleaning,
    "DailyAnalysis": DailyAnalysis,
    "Dashboard": Dashboard,
    "DataQuality": DataQuality,
    "Documents": Documents,
    "DrinkMenu": DrinkMenu,
    "Employees": Employees,
    "Events": Events,
    "Heute": Heute,
    "Incidents": Incidents,
    "Maintenance": Maintenance,
    "MyArea": MyArea,
    "MyShifts": MyShifts,
    "Onboarding": Onboarding,
    "PermissionsNew": PermissionsNew,
    "PriceCalculator": PriceCalculator,
    "QuickList": QuickList,
    "Recipes": Recipes,
    "Restock": Restock,
    "GuestHub": GuestHub,
    "Shopping": Shopping,
    "Suppliers": Suppliers,
    "TeamCalendar": TeamCalendar,
    "TeamMeeting": TeamMeeting,
    "TimeTracking": TimeTracking,
    "Todos": Todos,
    "Warehouse": Warehouse,
    "Wastage": Wastage,
    "Inventory": Inventory,
    "BusinessCard": BusinessCard,
    "Wusa": Wusa,
    // Hub-Seiten — mit Layout (Sidebar + Navigation)
    "TeamHub": TeamHub,
    "BetriebHub": BetriebHub,
};

// Special pages: with Layout wrapper
const SPECIAL_PAGES_WITH_LAYOUT = {
    "CleaningChecklist": CleaningChecklist,
    "EmployeeProfile": EmployeeProfile,
    "Stationsplan": Stationsplan,
};

// Public pages: NO layout wrapper (echte öffentliche Seiten ohne Auth/Sidebar)
const PUBLIC_PAGES = {
    "StorageLocationScan": StorageLocationScan,
    "Display": Display,
};

// Combined pages object (all accessible pages)
export const PAGES = {
    ...CORE_PAGES,
    ...SPECIAL_PAGES_WITH_LAYOUT,
    ...PUBLIC_PAGES,
}

export const pagesConfig = {
    mainPage: "Heute",
    Pages: PAGES,
    CorePages: CORE_PAGES,
    SpecialPagesWithLayout: SPECIAL_PAGES_WITH_LAYOUT,
    PublicPages: PUBLIC_PAGES,
    Layout: __Layout,
};