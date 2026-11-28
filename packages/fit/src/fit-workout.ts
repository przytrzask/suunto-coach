import type {
  Encodable,
  FileIdMesg,
  WorkoutMesg,
  WorkoutStepMesg,
} from "@garmin/fitsdk";
import { Encoder } from "@garmin/fitsdk";
import type {
  DatedSession,
  Repeat,
  Sport,
  Step,
  StepIntent,
  StepTarget,
} from "@rat-stack/core/contracts";
import {
  StepLengthSchema,
  StepTargetSchema,
  isRepeat,
} from "@rat-stack/core/contracts";
import { DateTime } from "effect";

import { asciiText, safeFileName } from "./ascii-text.js";

const STEP_NAME_MAX = 32;

const NOTES_MAX = 200;

const TITLE_MAX = 48;

const MAX_PERCENT_HEART_RATE = 99;

const MAX_PERCENT_POWER = 999;

const MS_PER_SECOND = 1000;

const FILE_ID_MESG = 0;

const WORKOUT_MESG = 26;

const WORKOUT_STEP_MESG = 27;

type StepFields = Partial<WorkoutStepMesg>;

type Intensity = NonNullable<WorkoutStepMesg["intensity"]>;

const CM_PER_METER = 100;

type FitSport = Pick<WorkoutMesg, "sport" | "subSport">;

const SPORTS: Record<Sport, FitSport> = {
  other: { sport: "generic" },
  ride: { sport: "cycling" },
  run: { sport: "running" },
  strength: { sport: "training", subSport: "strengthTraining" },
  swim: { sport: "swimming", subSport: "lapSwimming" },
  "trail-run": { sport: "running", subSport: "trail" },
};

const INTENSITIES: Record<StepIntent, Intensity> = {
  cooldown: "cooldown",
  recover: "recovery",
  rest: "rest",
  warmup: "warmup",
  work: "active",
};

export const fitSport = (sport: Sport): FitSport => SPORTS[sport];

export const fitIntensity = (intent: StepIntent): Intensity =>
  INTENSITIES[intent];

export const percentRange = (
  { high, low }: { readonly high: number; readonly low: number },
  ceiling: number
) => {
  const clamp = (fraction: number) =>
    Math.min(ceiling, Math.max(0, Math.round(fraction * 100)));

  return {
    high: Math.max(clamp(low), clamp(high)),
    low: Math.min(clamp(low), clamp(high)),
  };
};

const rangeText = (range: { readonly high: number; readonly low: number }) => {
  const { high, low } = percentRange(range, Number.POSITIVE_INFINITY);

  return low === high ? `${low}%` : `${low}-${high}%`;
};

export const targetNote = (target: StepTarget): string =>
  StepTargetSchema.match(target, {
    Effort: ({ label }) => `Effort: ${label}`,
    HeartRate: (range) => `${rangeText(range)} max HR`,
    Open: () => "",
    Power: (range) => `${rangeText(range)} FTP`,
    Speed: (range) => `${rangeText(range)} threshold speed`,
  });

const shownInName = (target: StepTarget) =>
  StepTargetSchema.guards.Speed(target) ||
  StepTargetSchema.guards.Effort(target);

const stepName = (step: Step) => {
  const name = asciiText(step.name, STEP_NAME_MAX);

  if (!shownInName(step.target)) {
    return name;
  }

  const target = StepTargetSchema.guards.Effort(step.target)
    ? step.target.label
    : rangeText(step.target);

  return asciiText(name === "" ? target : `${name} ${target}`, STEP_NAME_MAX);
};

const lengthFields = (step: Step): StepFields =>
  StepLengthSchema.match(step.length, {
    Distance: ({ meters }): StepFields => ({
      durationType: "distance",
      durationValue: Math.max(0, Math.round(meters * CM_PER_METER)),
    }),
    Time: ({ seconds }): StepFields => ({
      durationType: "time",
      durationValue: Math.max(0, Math.round(seconds * MS_PER_SECOND)),
    }),
    UntilLap: (): StepFields => ({ durationType: "open" }),
  });

const customTarget = (
  targetType: "heartRate" | "power",
  range: { readonly high: number; readonly low: number },
  ceiling: number
): StepFields => {
  const { high, low } = percentRange(range, ceiling);

  return {
    customTargetValueHigh: high,
    customTargetValueLow: low,
    targetType,
    targetValue: 0,
  };
};

const openTarget: StepFields = { targetType: "open" };

const targetFields = (step: Step): StepFields =>
  StepTargetSchema.match(step.target, {
    Effort: () => openTarget,
    HeartRate: (range) =>
      customTarget("heartRate", range, MAX_PERCENT_HEART_RATE),
    Open: () => openTarget,
    Power: (range) => customTarget("power", range, MAX_PERCENT_POWER),
    Speed: () => openTarget,
  });

const singleStepNotes = (session: DatedSession, step: Step) =>
  session.steps.length === 1 &&
  !isRepeat(session.steps[0] ?? step) &&
  (StepTargetSchema.guards.Effort(step.target) ||
    StepTargetSchema.guards.Open(step.target))
    ? session.description
    : "";

const stepMesg = (
  session: DatedSession,
  step: Step,
  messageIndex: number
): WorkoutStepMesg => {
  const notes = asciiText(
    [targetNote(step.target), singleStepNotes(session, step)]
      .filter((part) => part !== "")
      .join(". "),
    NOTES_MAX
  );

  const mesg: WorkoutStepMesg = {
    intensity: fitIntensity(step.intent),
    messageIndex,
    wktStepName: stepName(step),
    ...lengthFields(step),
    ...targetFields(step),
  };

  return notes === "" ? mesg : { ...mesg, notes };
};

const repeatMesgs = (
  session: DatedSession,
  entry: Repeat,
  first: number
): WorkoutStepMesg[] => {
  if (entry.steps.length === 0) {
    return [];
  }

  const steps = entry.steps.map((step, offset) =>
    stepMesg(session, step, first + offset)
  );

  return [
    ...steps,
    {
      durationType: "repeatUntilStepsCmplt",
      durationValue: first,
      messageIndex: first + steps.length,
      targetValue: Math.max(1, entry.times),
    },
  ];
};

export const workoutSteps = (session: DatedSession): WorkoutStepMesg[] => {
  const mesgs: WorkoutStepMesg[] = [];

  for (const entry of session.steps) {
    mesgs.push(
      ...(isRepeat(entry)
        ? repeatMesgs(session, entry, mesgs.length)
        : [stepMesg(session, entry, mesgs.length)])
    );
  }

  return mesgs;
};

const SERIAL_HEX_DIGITS = 8;

const serialNumber = (sessionId: string) => {
  const serial = Number.parseInt(
    sessionId.replaceAll("-", "").slice(0, SERIAL_HEX_DIGITS),
    16
  );

  return Number.isFinite(serial) && serial > 0 ? serial : 1;
};

export const encodeWorkout = (session: DatedSession): Uint8Array => {
  const steps = workoutSteps(session);
  const encoder = new Encoder();
  const description = asciiText(session.description, NOTES_MAX);

  const fileId: Encodable<FileIdMesg> = {
    manufacturer: "development",
    mesgNum: FILE_ID_MESG,
    product: 0,
    serialNumber: serialNumber(session.id),
    timeCreated: DateTime.toDateUtc(
      DateTime.makeUnsafe(`${session.date}T00:00:00Z`)
    ),
    type: "workout",
  };

  const workout: Encodable<WorkoutMesg> = {
    mesgNum: WORKOUT_MESG,
    numValidSteps: steps.length,
    wktName: asciiText(session.title, TITLE_MAX) || session.kind,
    ...fitSport(session.sport),
  };

  encoder
    .writeMesg(fileId)
    .writeMesg(
      description === "" ? workout : { ...workout, wktDescription: description }
    );

  for (const step of steps) {
    encoder.writeMesg({ ...step, mesgNum: WORKOUT_STEP_MESG });
  }

  return encoder.close();
};

export const workoutFileName = (session: DatedSession): string =>
  `${session.date} ${safeFileName(session.title, session.kind)}.fit`;
