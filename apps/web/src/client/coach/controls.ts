import { Listbox, RadioGroup } from "@foldkit/ui";

export const GOAL_PICKER_ID = "goal-event";

export const DAYS_PICKER_ID = "days-per-week";

export const STARTS_ON_PICKER_ID = "starts-on";

export const DAY_COUNTS = ["2", "3", "4", "5", "6", "7"] as const;

export const GoalPicker = Listbox.create();

export const DaysPicker = RadioGroup.create();
