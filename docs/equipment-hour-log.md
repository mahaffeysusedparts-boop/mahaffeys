# Equipment hour log and service reminders

Fleet & Tools now keeps a proper hour book and service schedule for the Bobcat T595, the John Deere 350G LC track hoe, and the 1985 Cat IT28B loader. Existing machines, hour meters, daily checks, and maintenance history stay in place.

## Entering hours

Each machine card has **Log hours**. Type the meter reading, including decimals such as `1250.5`, and save. The app stores who entered it, when, and that it came from quick entry.

The daily pre-start check still asks for the hour meter. That reading goes into the same hour book, so nobody has to type it twice. The current machine sign-off is still required.

A reading lower than the last one is blocked. A jump of more than 25 hours asks **Is this right?** before saving. Only an administrator can correct a typo or record a replaced meter, and a reason is required. The old reading stays in the history.

## Service schedule

Each machine has its own list of services. A service can be due by hours, by date, or both, whichever comes first.

Statuses:

- **OK**
- **Due soon** within 25 hours or 7 days
- **Due now** on the due hour or day
- **Overdue** past either limit
- **Needs setup** when nobody has recorded the last time the service was done

Daily and weekly greasing stay on the pre-start checklist, with an optional **Greased** checkbox, so they do not sit in “due soon” every day.

Starter schedules are filled in from the manufacturer intervals. Items marked uncertain in the source notes start switched off, with the source link, so an administrator can turn them on after checking the serial number. Bobcat engine oil starts at 100 hours for severe conditions.

If the last hours were entered a while ago, date reminders still work. Hour reminders can only use the last reading.

## Logging service

**Log service** lets a yard employee or yard manager check off every service that was done, confirm the hours, and add parts, cost, who did the work, notes, and an optional photo. Only the checked services reset. A repair can be saved with nothing checked. Logging an older service later does not roll a newer service back.

The hour or service entry and the machine update are saved together on the server.

## Who can do what

- Yard employees and yard managers can log hours and completed service, and can view schedules, history, and manuals.
- Administrators can also edit schedules, link manuals, and correct or void entries.
- Scale operators are unchanged and do not get Fleet & Tools by default.
- Saving the whole machine record, including its schedule, is limited to administrators. Hour and service logging use their own endpoints.

## Reminders

Fleet cards show flags such as `Cat loader: oil change in 18 hours`. The dashboard morning list uses the same due rules, with overdue items first. The morning phone alert to administrators and yard managers uses those same rules and sends nothing when nothing is due.

Signed-in staff with Fleet access can read `GET /api/fleet/due-services`. Each row has the machine, the service, and the hours or days left.

## Manuals

Each machine shows every linked Learn document with its real title, not just the first two labeled “Manual.”

## Backups and public inventory

Hour readings and service photos are included in server backups. This fleet data stays off the public inventory.
