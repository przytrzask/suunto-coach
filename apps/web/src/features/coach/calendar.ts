import type { Calendar } from "@foldkit/ui";
import { Match } from "effect";
import type { Html } from "foldkit/html";
import { inertHtml as ih } from "foldkit/html";

export const chevronDown = (className = "size-4"): Html =>
  ih.svg(
    [
      ih.AriaHidden(true),
      ih.Class(className),
      ih.Xmlns("http://www.w3.org/2000/svg"),
      ih.Fill("none"),
      ih.ViewBox("0 0 24 24"),
      ih.StrokeWidth("1.5"),
      ih.Stroke("currentColor"),
    ],
    [
      ih.path([
        ih.StrokeLinecap("round"),
        ih.StrokeLinejoin("round"),
        ih.D("M19.5 8.25l-7.5 7.5-7.5-7.5"),
      ]),
    ]
  );

const wrapper = "flex min-h-[260px] min-w-[248px] select-none flex-col gap-3";

const navButton =
  "inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground";

const headingButton =
  "inline-flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm font-medium tabular-nums hover:bg-accent";

const headingText = "text-sm font-medium tabular-nums";

const focused =
  "group-data-[focused]:outline-2 group-data-[focused]:outline-offset-2 group-data-[focused]:outline-ring";

const selected =
  "group-data-[selected]:bg-primary! group-data-[selected]:text-primary-foreground!";

const dayButton = `flex size-8 cursor-pointer items-center justify-center rounded-md text-sm tabular-nums hover:bg-accent group-data-[today]:bg-accent group-data-[outside-month]:text-muted-foreground group-data-[disabled]:cursor-not-allowed group-data-[disabled]:opacity-40 ${selected} ${focused}`;

const monthYearGrid = "grid flex-1 grid-cols-3 grid-rows-4 gap-1 outline-none";

const monthYearButton = `flex size-full cursor-pointer items-center justify-center rounded-md text-sm tabular-nums hover:bg-accent group-data-[today]:bg-accent group-data-[disabled]:cursor-not-allowed group-data-[disabled]:opacity-40 ${selected} ${focused}`;

const cellClass = "group flex items-center justify-center";

export const calendarView = (attributes: Calendar.CalendarAttributes): Html =>
  Match.value(attributes).pipe(
    Match.tagsExhaustive({
      Days: (days) =>
        ih.div(
          [...days.root, ih.Class(wrapper)],
          [
            ih.div(
              [ih.Class("flex items-center justify-between gap-2")],
              [
                ih.button(
                  [...days.previousMonthButton, ih.Class(navButton)],
                  ["‹"]
                ),
                ih.button(
                  [
                    ih.Id(days.heading.id),
                    ...days.headingButton,
                    ih.Class(headingButton),
                  ],
                  [days.heading.text, chevronDown("size-3")]
                ),
                ih.button(
                  [...days.nextMonthButton, ih.Class(navButton)],
                  ["›"]
                ),
              ]
            ),
            ih.div(
              [...days.grid, ih.Class("flex flex-col gap-1 outline-none")],
              [
                ih.div(
                  [...days.headerRow, ih.Class("grid grid-cols-7 gap-1")],
                  days.columnHeaders.map((header) =>
                    ih.div(
                      [
                        ...header.attributes,
                        ih.Class(
                          "py-1 text-center text-xs font-normal text-muted-foreground"
                        ),
                      ],
                      [header.name]
                    )
                  )
                ),
                ...days.weeks.map((week) =>
                  ih.div(
                    [...week.attributes, ih.Class("grid grid-cols-7 gap-1")],
                    week.cells.map((cell) =>
                      ih.div(
                        [...cell.cellAttributes, ih.Class(cellClass)],
                        [
                          ih.button(
                            [...cell.buttonAttributes, ih.Class(dayButton)],
                            [cell.label]
                          ),
                        ]
                      )
                    )
                  )
                ),
              ]
            ),
          ]
        ),
      Months: (months) =>
        ih.div(
          [...months.root, ih.Class(wrapper)],
          [
            ih.div(
              [ih.Class("flex items-center justify-center gap-2")],
              [
                ih.button(
                  [
                    ih.Id(months.heading.id),
                    ...months.headingButton,
                    ih.Class(headingButton),
                  ],
                  [months.heading.text, chevronDown("size-3")]
                ),
              ]
            ),
            ih.div(
              [...months.grid, ih.Class(monthYearGrid)],
              months.cells.map((cell) =>
                ih.div(
                  [...cell.cellAttributes, ih.Class(cellClass)],
                  [
                    ih.button(
                      [...cell.buttonAttributes, ih.Class(monthYearButton)],
                      [cell.shortLabel]
                    ),
                  ]
                )
              )
            ),
          ]
        ),
      Years: (years) =>
        ih.div(
          [...years.root, ih.Class(wrapper)],
          [
            ih.div(
              [ih.Class("flex items-center justify-between gap-2")],
              [
                ih.button(
                  [...years.previousPageButton, ih.Class(navButton)],
                  ["‹"]
                ),
                ih.h2(
                  [ih.Id(years.heading.id), ih.Class(headingText)],
                  [years.heading.text]
                ),
                ih.button(
                  [...years.nextPageButton, ih.Class(navButton)],
                  ["›"]
                ),
              ]
            ),
            ih.div(
              [...years.grid, ih.Class(monthYearGrid)],
              years.cells.map((cell) =>
                ih.div(
                  [...cell.cellAttributes, ih.Class(cellClass)],
                  [
                    ih.button(
                      [...cell.buttonAttributes, ih.Class(monthYearButton)],
                      [cell.label]
                    ),
                  ]
                )
              )
            ),
          ]
        ),
    })
  );
