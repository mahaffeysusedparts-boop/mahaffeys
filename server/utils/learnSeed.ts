import type { LearnCategory, LearnKind } from "./learnModel";

export const GENERAL_GUIDE_NOTE =
  "General guide - follow Mahaffey's own rules and ask a manager if anything here differs.";

export const STARTER_SEED_KEY = "learn-starter-2026-12";

export interface LearnSeedRecord {
  id: string;
  title: string;
  category: LearnCategory;
  kind: LearnKind;
  summary: string;
  bodyMarkdown: string | null;
  sortOrder: number;
  fileName?: string;
}

const id = (suffix: string) => `c0ffee00-0000-4000-8000-${suffix.padStart(12, "0")}`;

function guide(record: Omit<LearnSeedRecord, "kind" | "bodyMarkdown"> & { body: string; general?: boolean }): LearnSeedRecord {
  const note = record.general ? `\n\n${GENERAL_GUIDE_NOTE}` : "";
  return {
    id: record.id,
    title: record.title,
    category: record.category,
    kind: "guide",
    summary: record.summary,
    bodyMarkdown: `${record.body.trim()}${note}`,
    sortOrder: record.sortOrder,
  };
}

export function learnSeedRecords(): LearnSeedRecord[] {
  return [
    {
      id: id("1"),
      title: "Copper Grading Cheat Sheet",
      category: "Copper & Metal Grading",
      kind: "file",
      summary: "One-page copper grading cheat sheet. Open it here to view or print.",
      bodyMarkdown: null,
      sortOrder: 10,
      fileName: "copper-grading-cheat-sheet.pdf",
    },
    guide({
      id: id("2"),
      title: "Signing in",
      category: "How to Use the App",
      summary: "Sign in with your username and password, or request an account.",
      sortOrder: 10,
      body: `
The sign-in screen is titled **Mahaffeys Local**.

## Sign in

1. Open the app on the office computer or the iPad.
2. Stay on the **Sign In** tab.
3. Type your username or email in **Username or Email**.
4. Type your password in **Password**.
5. Tap **Sign In to Workstation**.
6. The home screen opens. Your name is in the top bar.

## If you do not have an account

1. Open the **Request Access** tab.
2. Fill in **Full Name**, **Username**, and **Password**. The password needs at least 8 characters.
3. Choose a **Requested Role**: **Yard Employee (General Yard Access)**, **Scale Operator (Intake, Scale & Tickets)**, or **Yard Manager (Full Operations)**. Administrator is not on this list. Everyone can view Pricing. An administrator changes prices.
4. Tap **Submit Access Request**.
5. The next screen is **Account Review Pending**. An administrator has to approve you before you can use the yard screens.
6. Tap **Check Approval Status / Refresh** after they approve you. **Sign Out** is on that screen too.

## A few other things on that screen

- **Public Yard Parts & Inventory Catalog (Guest Access)** opens the public car list. Customers can use it without a password. It is not the scale.
- If the screen says **Database server unavailable**, the yard server is not reachable. Tell a manager.
- The menu button (three lines) opens the page list on a phone or iPad. On a wide screen the pages are across the top. **More** lists them again if the row is cut off.
`,
    }),
    guide({
      id: id("3"),
      title: "Starting a scrap load",
      category: "How to Use the App",
      summary: "Collect the seller, then send the load to the scale. This step does not pay anyone.",
      sortOrder: 20,
      body: `
Open **Scrap Metal Scale** in the menu. The screen says **What are you starting?**

- **New scrap load** collects the seller, then hands the load to the scale.
- **Open scale queue** opens loads that were already saved.
- **New vehicle** is a car intake, not a scale ticket. See **Yard cars and the public inventory**.

## New scrap load

1. Tap **New scrap load**.
2. If this person has sold here before, use **Find Registered Customer** and search their name.
3. Type **Seller Name**. The load will not save without a name.
4. Fill in **Required before payment**. Depending on yard settings, that can include phone, driver license or ID number, **Actual ID type**, **Actual ID issuing state / jurisdiction**, **Vehicle License Plate**, and **Seller address**. The screen tells you what can wait until payment.
5. Photos are **ID / License**, **Seller Face**, **Vehicle 45°**, **License Plate**, and **Cargo Load**. Tap **Open Photo Compliance Studio** to take them. A **Scrap Permit** photo is optional and can be captured in the same studio. Intake continues without it.
6. The receipt number is **Receipt #**. Tap **New #** if you need a different one.
7. Tap **Continue to Scale**.

That button saves the load. It does not record a payment. The screen then opens **Weigh & pay**.

If every scale slot is full, the message tells you to open the scale queue and finish or void a load. Your draft stays.

## Coming back to a load

- On **Intake home**, **Resume previous workspace** returns you to the last intake screen on this device.
- **Unfinished intake found** means a draft is still on this workstation. Tap **Resume draft** or **Discard draft**.
- The buttons **Intake home**, **New scrap load**, **Open scale queue**, and **New vehicle** switch workspaces. If the app tells you to resolve the current work first, do that before switching.

From intake home you can also open **Bin Inspection** and **Unpaid purchases / receipt copies**.
`,
    }),
    guide({
      id: id("4"),
      title: "Weighing a load and recording payment",
      category: "How to Use the App",
      summary: "Weigh on the platform or truck in and out, then record the real cash or check.",
      sortOrder: 30,
      body: `
From **Scrap Metal Scale**, tap **Open scale queue**, or continue straight from **Continue to Scale**. The title is **Weigh & pay**.

1. Choose the scale if more than one is set up. **No Scale** means you will type the weight.
2. Under **Active Intakes — Switch Transactions**, tap **Open This Intake** or **Continue This Intake**. You can filter with **All** and **Needs details**, or search by name, phone, plate, or ticket number.
3. Under **Choose weighing type**, pick one:
   - **Small Load / Platform** — weigh the material. Subtract a container if there is one.
   - **Single Load / Truck IN–OUT** — weigh the loaded truck, unload, then weigh the empty truck.

## Small load / platform

1. Pick the **Metal grade**.
2. When the scale is stable, tap **Capture Stable Weight**. If the scale is down, type the pounds and tap **Capture Manual**. Manual weights are marked MANUAL.
3. Tare is **No container tare — gross equals net**, the scale's own tare, or **Manual container tare**.
4. Tap **Add Weight · Keep Ticket Open**. You can add another grade the same way.

## Truck in and out

1. The loaded truck drives on. Tap **LOG IN WEIGHT**. The screen stores **IN (Gross)**.
2. They unload. The empty truck drives back on. Tap **LOG OUT WEIGHT**. Net is IN minus OUT.
3. Pick the metal grade. The screen says to pick it while the load dumps, or when it says to assign the grade.
4. Tap **Add Load · Keep Ticket Open**.
5. If the scale is offline, use **Log IN Manually** or **Log OUT Manually** under **Manual Fallback**.

Do not pay while a weighing is still open. The screen says **Unfinished weighing blocks finalization**. Finish the weighing or cancel it first.

The scale buttons **ZERO** and **TARE** / **CLEAR TARE** belong to the live scale. **RED — STAY ON SCALE**, **GREEN — PROCEED OFF SCALE**, and **All lights off** are under **Scale traffic light controls** when that panel is on the page.

A truck load can also show a bin inspection summary. Inspections are entered on **Bin Inspection**. A scale operator can open that page, but the inspection editor is view-only for that role.

## Review and payment

The box is **Review & payment**. It shows the lines, payable pounds, and purchase amount.

1. Under **Record actual payment**, the screen chooses **Cash** or **Check**. The note on that box says ferrous or mixed loads can be cash through $100, and non-ferrous-only loads can be cash through $25. Above that, it asks for a check.
2. For a check, type the real number in **Record Check Number**. Nothing invents a number for you.
3. If **Permit reference** or **Supporting documentation reference** is marked required, fill those in.
4. If the review checkbox is on the screen, read it and check it. It says you reviewed the seller, weights, grades, and deductions.
5. Open **What is stopping completion?** and fix every item. **Take me there** jumps to that field.
6. Tap **Complete & Record Payment** only after the cash is actually handed over or the check is actually written. The ticket is saved as paid, and both receipt copies say PAID.
7. The receipt opens so you can print it. See **Printing from the iPad**.

Only a scale operator, yard manager, or administrator can record a payment. If your account cannot, the screen says so. Ask one of those people to finish it.

If a message says the payment was not confirmed, do not hand the money over a second time. Use the reconcile button on that warning.

**Switch transaction** leaves this seller on the queue without paying. **Void Transaction** cancels a load. On a paid ticket, only a yard manager or administrator can void it, and voiding does not take the payout back by itself.

**Start another scrap load** begins a new seller. Cash that was finalized but not yet paid shows on **Cash Drawer** under **Buying payments**. Use **Record payment** there, then **Complete & Record Payment**. **Receipt copy** reprints one that is already paid.
`,
    }),
    guide({
      id: id("5"),
      title: "Finding or reprinting a ticket",
      category: "How to Use the App",
      summary: "Search the ticket ledger, open the receipt again, and void only when you mean to.",
      sortOrder: 40,
      body: `
Open **Ticket Ledger**. The title is **Intake Ticket & Payout Ledger**.

1. Search with **Search ticket #, seller name, plate or VIN...**
2. Use the tabs **All Tickets**, **Car Salvage**, and **Scrap Metal**.
3. **Hide Voided** and **Show Voided** turn voided tickets on or off.
4. Tap **Receipt** on the row to open the receipt again and print it.
5. If the payout was a check, the check button is **Print voucher check**. It needs the check number that was recorded when the ticket was paid.
6. The eye button opens the compliance view for that ticket.

An administrator or manager can change a receipt number from **Update Receipt Number** when that dialog is open.

## Voiding

1. Tap the void button on the row. The dialog is **Void Transaction** and the ticket number.
2. Pick a reason: **Seller left**, **Load refused**, **Entry error**, **Duplicate**, or **Other**.
3. A paid or finalized ticket needs a yard manager or administrator. The dialog says that.
4. Voiding does not reverse the payout. The cash or check is still out unless someone handles that outside this button.

**Export CSV** downloads the tickets currently in the list. **TOTAL PERIOD PAYOUT** is the completed payouts in that list.
`,
    }),
    guide({
      id: id("6"),
      title: "Printing from the iPad",
      category: "How to Use the App",
      summary: "Print a receipt, check, sticker, or guide on this iPad or on a shared printer.",
      sortOrder: 50,
      body: `
You can print from the browser on the iPad, or send the job to a printer that was added in Settings.

## On this iPad

1. Open the thing you want to print.
2. Tap the print button for that screen:
   - Receipt: **Print Both Copies**. One copy is for the seller and one stays with the yard. The receipt says it is valid only after the seller and a yard representative sign it by hand. The signature lines are **Seller / Customer Signature** and **Yard Representative Signature**.
   - Check: **Print Check** on the receipt, or **Print issued check copy** from the check window.
   - Vehicle sticker: **Print Sticker**.
   - Yard map: **Print** on the map controls.
   - A Learn guide or picture: **Print**.
3. Use the iPad print dialog and pick the printer, or tap Share if that is what the iPad shows.

A PDF in Learn opens with **Open PDF**. Print it from the PDF viewer. The page print button does not always print the PDF itself.

## Shared network printer

A manager adds printers in **Settings** under **Shared network printers**.

1. Enter **Printer name**, **Printer IP / hostname**, and **IPP queue path**.
2. Choose **Receipts / documents** or **Vehicle stickers**.
3. Tap **Add printer**. **Refresh list** reloads them. **Remove** takes one off.

When a receipt, check, sticker, Learn guide, or Learn picture shows **Choose printer**, pick the printer and tap **Print direct**.

If that fails, the message is **Network printing failed — use device print dialog**. Tap **Print on this device**.

Sticker printers and receipt printers are separate. A sticker will not list receipt-only printers.
`,
    }),
    guide({
      id: id("7"),
      title: "Yard cars and the public inventory",
      category: "How to Use the App",
      summary: "What customers see, and where staff add and update cars.",
      sortOrder: 60,
      body: `
There are two car lists. They are not the same screen.

## What customers can open

**Public Inventory** does not need a password. The title is **Public Vehicle Inventory & Part Locator**.

- **Vehicle search** finds a year, make, model, or VIN.
- **Yard section** filters the list. **All Yard Sections** clears that filter.
- **Parts Prices**, **Parts Interchange Lookup**, and **Save Vehicle Request** are on this page.

Use this when you are showing a customer what is on the public list. It is not where you weigh a seller.

## Staff yard cars

Open **Junk Yard Cars**. The title is **Parts Processor & Yard Workstation**.

- **Scan vehicle tag** looks up a car from its tag.
- **Single Car** adds one. The dialog is **Add Vehicle to Yard**. Saving an existing one says **Update Vehicle**.
- **Bulk Add CSV** brings in a file of cars.
- **Issue $2.00 Gate Pass** is the button that prints a gate-pass wristband. The words on the button are the price the screen uses.
- **Core Refund** opens the core refund screen.
- Open a car for the staff record, marked **Staff vehicle record**. The buttons are **Move / update status**, **Dismantling log**, **Edit details**, **Add photo**, **Window tag**, and **Open yard map**.

## A car that just arrived on a tow

That starts on **Scrap Metal Scale**, not on the public list.

1. Tap **New vehicle**. The card says **Vehicle intake · no scale**.
2. The form title is **Fast Tow Driver Vehicle Intake**.
3. Fill in the vehicle and the seller. **Find Returning Seller** searches people already on file. Photograph the front of the seller ID as usual. A scrap permit photo is optional and saved with the seller the same way.
4. Tap **Save to Pending Group**. It is saved as pending.
5. **Print Sticker After Saving** becomes **Print Saved Vehicle Sticker** once it has saved.

Those cars stay in the pending group until someone finishes them on **Junk Yard Cars**.
`,
    }),
    guide({
      id: id("8"),
      title: "Using the Learn tab",
      category: "How to Use the App",
      summary: "Find a guide, open a PDF, and print it. Managers can add and edit.",
      sortOrder: 70,
      body: `
**Learn** is in the main menu, and on the home screen under **Yard Station Quick Launchers**. You have to be signed in.

## Find something

1. Open **Learn**.
2. Type in **Search guides**. It matches the title, the short description, and the words in a written guide.
3. Guides are grouped: **How to Use the App**, **Scale & Tickets**, **Copper & Metal Grading**, **Pull-a-Part Yard**, **Safety**, and **Equipment**.
4. Tap a card to open it.
5. A written guide shows on the page. Tap **Print**, or **Print direct** if a shared receipt printer is set up.
6. A PDF or photo shows on the page. Tap **Open PDF** for a PDF, then print from the PDF viewer. Photos use **Print**.
7. A link opens the outside page. It leaves this app.
8. **All guides** goes back to the list.

An empty category says nothing has been added there yet.

## Who can change the list

Yard employees and scale operators can read, search, and print.

A yard manager or an administrator also sees **Add resource**, **Edit**, and **Delete**. Deleting asks you to confirm. A deleted starter guide does not come back by itself.

To add one: choose **Written guide**, **PDF or image**, or **Link**, pick the category, and save. For a guide, a blank line starts a new paragraph, and a line that starts with a dash becomes a step.

If **Learn** is missing from your menu, an administrator may have customized **Role Page Access** in Settings. Ask them to turn **Learn** on for your role.
`,
    }),
    guide({
      id: id("9"),
      title: "The other main screens",
      category: "How to Use the App",
      summary: "What each menu item is for, in the words on the screen.",
      sortOrder: 80,
      body: `
Your menu only shows pages your role can open. An administrator can change that under **Role Page Access** in Settings.

- **Dashboard** is the home screen, labeled **YARD COMMAND CENTER**. **Start New Intake** opens the scale. **Open Operations** opens the operations screen. **Select a scale** chooses which scale the home screen watches. **Configure Scales** is for the scale setup.
- **Operations** is **Operations Command Center**. **Refresh** reloads it. **Acknowledge** clears an alert you have seen. Yard managers and administrators can open **Alert rules** and **Set goals**.
- **Bin Inspection** is where a truck load's deductions are reviewed. Pick the load. A scale operator can look, but that role cannot edit the inspection.
- **Compliance & NMVTIS** is **NMVTIS Compliance & Legal Hub**. It exports vehicle batches and keeps the NMVTIS log. Downloading a file is not the same as confirming that NMVTIS received it. The screen says to confirm only after it was actually submitted.
- **IP Cameras** is **Camera Feeds & Video Stream Station**. **Refresh Feeds** reloads the cameras. **Add IP Camera** is how a camera is added.
- **Containers** is **Roll-Off Dumpster & Commercial Dispatch Hub**. **Dispatch Container Drop** starts a container job.
- **Cash Drawer** is **Paymaster Cash Drawer & Vault Station**. **Buying payments** lists purchases that are ready to pay or already paid. **End of Day**, **Physical Bill Audit**, and **Add Cash Float** are the drawer buttons.
- **Yard Map** is **Yard Map Builder**. You can place items, turn on the heatmap, measure, and tap **Print**.
- **Mill Shipments** tracks loads going to a mill. **New load** starts one. **+ Add mill** adds a mill name. Open a load for **Print load details**. Settling a delivered load is for a yard manager or administrator.
- **Analytics** holds **Reports**, operations review, scale activity, and system health. **Business intelligence** is for administrators.
- **Team Ops** is **Team operations**. The tabs are **Time clock**, **Checklists**, **Task board**, and **Equipment**.
- **Fleet & Tools** tracks equipment service and tool checkout. The tabs are **Equipment**, **Maintenance**, and **Tools**.
- **Customers** is **Seller Compliance & Customer Registry**. **Register Customer** adds a seller. You can edit a profile and merge duplicates.
- **Settings** is where yard settings, shared printers, pricing, users, and server tools live. Some sections are only for an administrator. **Save Yard Settings** stores changes on the yard settings screen.

The phone and iPad menu has **Find a page...** if the list is long, and **Search all yard records** for tickets, vehicles, customers, and shipments you are allowed to see.
`,
    }),
    guide({
      id: id("a"),
      title: "Metal sorting basics",
      category: "Copper & Metal Grading",
      summary: "Magnet test, common grades, and keeping a load clean.",
      sortOrder: 20,
      general: true,
      body: `
Sort before you weigh. A mixed pile gets downgraded or sent back.

## Ferrous and nonferrous

- **Ferrous** metal has a lot of iron. A magnet grabs it. Steel, iron, shred, and cast iron are ferrous.
- **Nonferrous** metal does not have much iron. A magnet does not grab it. Copper, brass, aluminum, and most stainless are in this group. Some stainless can tug a magnet weakly. A weak tug is not a reason to throw it in with steel or with copper. Ask.

## Magnet test

1. Use a magnet that is clean.
2. Touch the metal, not the dirt or the paint pile on top.
3. A hard grab means steel or iron until someone checks it.
4. No grab means it might be copper, aluminum, brass, or stainless. Look again for steel bolts, brackets, and screws.

## Names you will hear

These are general grade names, not Mahaffey's prices.

- **#1 copper**: bare copper pipe or wire. No paint, solder blobs, fittings, brass, or insulation.
- **#2 copper**: copper that still has paint, solder, fittings, or light dirt. It is still copper. It is not #1.
- **Insulated wire**: copper or aluminum wire with the plastic still on. Keep it out of the bare copper box. Do not burn the insulation off.
- **Brass**: yellow metal. Faucets, valves, and fittings are common. Pull the steel screws.
- **Stainless**: sinks, tanks, and some trim. Do not mix it into steel or into copper.
- **Cast**: heavy cast iron, such as machinery housings. The magnet sticks. Keep it out of light shred if the yard separates it.
- **Shred**: light steel meant for the shred pile, after fluids, batteries, and the other prep in the fluids guide are done.
- **Tin**: light painted or coated steel sheet. The magnet sticks.

## Keep the load clean

Dirt, trash, wood, plastic, rubber, and closed tanks do not belong in a metal grade. Steel left on copper or brass downgrades the pile. Insulation left on wire is not bare copper.

If you are not sure, set the piece aside and ask. Do not guess a price. The **Copper Grading Cheat Sheet** in this same category is the one-page sheet to open on the scale desk.
`,
    }),
    guide({
      id: id("b"),
      title: "Copper radiators and heater cores",
      category: "Copper & Metal Grading",
      summary: "Clean versus dirty, and getting steel and plastic off.",
      sortOrder: 30,
      general: true,
      body: `
A radiator is not automatically copper. Look at the metal before it goes in a box.

## Clean and dirty

- **Clean** copper radiator or heater core means the copper tubes and fins are what is left. Steel tanks, iron brackets, and plastic ends are already off.
- **Dirty** means steel, iron, plastic, or other material is still attached. Do not sell or pile that as clean copper.

## Prep

1. Knock the loose dirt off.
2. Unbolt or cut off steel side tanks, frames, and brackets.
3. Pull plastic tanks, caps, and overflow bottles.
4. Run a magnet over what is left. If it grabs, steel is still on it.
5. Put only the copper in the copper box.

Fins are sharp. Wear gloves and eye protection. The cutting guide covers the torch and the saw.

## Do not mix these in

- An **aluminum** radiator is silver and lighter. It is not copper. It gets its own pile.
- A **heater core** is the small radiator from the cab. Same rule: copper with copper, aluminum with aluminum, and steel or plastic off if the grade is supposed to be clean.
- Brass fittings are brass, not #1 copper. Pull them or leave the piece in a dirty grade.

The **Copper Grading Cheat Sheet** in this category is the picture sheet for the bench.
`,
    }),
    guide({
      id: id("c"),
      title: "Yard safety and PPE",
      category: "Safety",
      summary: "Glasses, boots, gloves, and staying out of the equipment.",
      sortOrder: 10,
      general: true,
      body: `
Wear the gear before you start the job, not after something slips.

- **Eyes**: safety glasses. Add a face shield for grinding or cutting.
- **Hands**: gloves that fit the work. Use cut-resistant gloves for sheet metal. Do not wear loose gloves around a spinning blade.
- **Feet**: boots with a hard sole. No open toes in the yard.
- **Visibility**: a hi-vis shirt or vest when loaders, forklifts, or trucks are moving.
- **Hearing**: use the hearing protection the yard provides around the crusher, the shear, or other loud equipment.

## Around machines

- Stay out of the swing of a loader, a forklift, and the crusher.
- If you cannot see the operator, assume the operator cannot see you. Move to where you can be seen, or get out of the area.
- Never walk or stand under a load that is in the air.
- Do not ride on a forklift, and do not ride in a bucket.
- Backup alarms and horns mean stop and look.

Keep aisles clear of jacks, parts, and fluid. Tell a manager about a spill, a leak, or a damaged tool before you keep using it.

Customers in the pull-a-part yard need the same clearance from equipment. See **Helping pull-a-part customers**.
`,
    }),
    guide({
      id: id("d"),
      title: "Torch, saw, and cutting safety",
      category: "Safety",
      summary: "Fire watch, tanks, fuel lines, and airbags.",
      sortOrder: 20,
      general: true,
      body: `
Only cut if the yard has told you that you may use that tool. This page is not a certification.

## Before you light a torch or start a saw

1. Look on both sides of the cut. People, hoses, batteries, and fuel lines are easy to miss.
2. Have a fire watch: another person, or a clear plan, plus water or an extinguisher you can reach.
3. Sparks travel. Wet down dry grass, paper, and upholstery nearby if the yard's practice is to do that, and check the area again after you stop.

## Do not cut these

- **Fuel tanks, fuel lines, and sealed cylinders** can explode or throw burning fuel. Do not cut them. Ask a manager how the yard empties and marks them safe.
- **Airbags and seat belt pretensioners** can fire if they are cut or crushed the wrong way. Do not cut into a steering wheel, a seat, or the dash until the yard's airbag step is done.
- **Refrigerant lines** are covered in the fluids guide. Do not cut an A/C line to vent it.

## While you cut

- Shut a torch off the way you were trained. Do not walk away from a lit torch.
- Keep gas cylinders upright, capped when you move them, and out of the cut zone.
- On a saw, keep the guard on, use a blade meant for that metal, and do not force the cut. No loose sleeves.

If a fire starts, get people clear and use the extinguisher only if you can do it without getting trapped. Then tell a manager.
`,
    }),
    guide({
      id: id("e"),
      title: "Fluids, batteries, mercury switches, tires, and refrigerant",
      category: "Safety",
      summary: "What has to come off a vehicle before it is crushed, and why.",
      sortOrder: 30,
      general: true,
      body: `
Crushing or shredding a vehicle with fluids, batteries, mercury, tires, or refrigerant still in it spills poison, starts fires, and can break the law. Pull them before the car goes to the crusher.

## Fluids

- **Gasoline and diesel** burn. Drain into the yard's approved container. No smoking, no cutting nearby.
- **Motor oil, transmission fluid, coolant, brake fluid, and power steering fluid** go in the labeled used-fluid containers. Do not dump them on the ground or into a ditch.
- On a vehicle intake, the app has a **Fluids Drained** mark. Use it only when they are actually drained.

## Batteries

Lead-acid batteries are heavy and full of acid. Carry them upright. Store them in the battery area, not in a shred pile or a crusher charge. They are recycled, not crushed.

## Mercury switches

Some older hood and trunk lights used a small capsule of mercury. Mercury is toxic. If you find one, do not break the capsule and do not throw it in the steel. Put it in the yard's mercury container and tell a manager.

## Tires

Take the tires off before crushing when that is the step for that car. Do not hide tires inside a scrap load.

## Refrigerant

Refrigerant from car A/C and from refrigerators is not supposed to be vented into the air. Only a person with the right recovery equipment should remove it. Do not cut an A/C line or a refrigerator compressor to let it hiss out.

On a refrigerator, take the door off so nobody can get shut inside, and do not send it to the crusher with the refrigerant still in it.

If you are not sure a car or an appliance is ready, leave it out of the crusher and ask.
`,
    }),
    guide({
      id: id("f"),
      title: "Catalytic converter handling and records",
      category: "Safety",
      summary: "Loose converters need paperwork. Do not guess.",
      sortOrder: 40,
      general: true,
      body: `
A converter still on a car is part of that car. A converter already cut off is a **used, detached catalytic converter**. South Carolina law treats buying and holding those differently from ordinary scrap. Read **South Carolina scrap buying rules** in Scale & Tickets, and ask a manager before you buy a loose one.

## At the scale and in the yard

- Do not buy a loose converter from a walk-up seller unless a manager says the paperwork is complete.
- On a car the yard buys, the vehicle intake screen has a **Catalytic Converter** mark. Check it only if that is true.
- Keep loose converters in the place the yard has set for them. Do not drop them in an open copper box.
- The purchase record stays with the other nonferrous records.

## What the statute expects on a loose converter

This is only a summary. The statute lists documentation a seller has to be able to show, including:

- the name of the person or company that removed the converter
- the name of the person the work was done for
- the make and model of the vehicle it came off
- the vehicle identification number
- the part number or other identifying number
- the title or registration showing the seller's ownership of that vehicle

False, altered, or made-up paperwork is a crime. The statute also says each converter can be its own charge. Do not take one "just this once" because the seller is in a hurry.

There are more rules and a few exceptions in the statute, including who is allowed to purchase a used, detached converter at all. Do not decide someone is exempt on your own.

This is a plain-language summary of South Carolina law, not legal advice. The official text is [S.C. Code Section 16-17-680](https://www.scstatehouse.gov/code/t16c017.php).
`,
    }),
    guide({
      id: id("10"),
      title: "South Carolina scrap buying rules",
      category: "Scale & Tickets",
      summary: "A short summary of S.C. Code Section 16-17-680 for the scale desk. Not legal advice.",
      sortOrder: 10,
      general: true,
      body: `
This is a plain-language summary of South Carolina law, not legal advice. The official text is [S.C. Code Section 16-17-680](https://www.scstatehouse.gov/code/t16c017.php). Read it, and ask a manager if a purchase is unusual. The statute is long and it has penalties. This page does not list every exception.

## Who needs a permit

A business that buys nonferrous metal has to have a **permit to purchase** nonferrous metals from the sheriff. An employee buying at the yard's fixed site does not get a separate purchase permit, as long as they are doing their job.

A person who brings nonferrous metal in to sell needs a **permit to transport and sell** nonferrous metals. The statute lets a recycler hold the metal while the seller goes to get that permit. It does not let you skip the permit.

The statute's examples of nonferrous metals include copper wire, copper-clad steel wire, copper pipe, copper bars, copper sheet, aluminum other than cans, aluminum-copper mix, catalytic converters, lead-acid batteries, steel propane tanks, and stainless steel beer kegs.

## What to record on a nonferrous purchase

The statute says the purchase record includes, at a minimum:

- the date
- the seller's name and address
- a photocopy of the seller's identification
- a photocopy of the seller's permit to transport and sell, if that permit applies
- the license plate of the seller's vehicle, **if available**
- the seller's photograph, or a video used instead of a photograph
- the weight and size, or another real description of the metal
- the amount paid
- a signed statement that the seller is the rightful owner or is allowed to sell the metal

A photo already on file can be used again, but the statute says to update that photo at least once a year. A video used instead of a photo has to be kept at least 120 days. The purchase record itself is kept for **one year** from the date of purchase, and it has to be open for inspection during regular business hours.

Acceptable ID in the statute is a South Carolina driver's license, a South Carolina identification card, a driver's license from another state that has the photo on the face of the card, or a military ID.

In this app, seller name, ID, plate, photos, weight, and payment are collected on **Scrap Metal Scale**. The printed receipt has a **Seller Certification Statement** and a handwritten **Seller / Customer Signature** line. Both the seller and a yard representative sign it. If something the statute asks for is not a field on the screen, such as a copy of the seller's transport permit, follow the yard's paper or photo process. Do not skip it because the button will still save.

## How copper, converters, and beer kegs are paid

The statute says a recycler shall not pay **cash** for copper, catalytic converters, or beer kegs when the purchase totals **twenty-five dollars or more**. That payment is by check, made out to the seller. The recycler does not cash that check, and does not use an ATM or a cash card in place of the check. It also says not to do more than one cash transaction per day per seller for those items.

The scale screen has its own payment rule written on **Record actual payment**: ferrous or mixed cash through $100, and non-ferrous-only cash through $25, with a check above that. Follow the screen, and follow a manager if the yard's rule is stricter than the statute. The screen's rule is not a substitute for reading the statute.

## A few things the statute says not to buy

- An iron or steel manhole cover.
- An iron or steel drainage grate.
- A **coil** (the copper or aluminum coil from a heating or air-conditioning system) unless the seller is an exempt seller under the statute or has a bill of sale from a contractor licensed under Title 40, Chapter 11, showing the coil came from a unit the contractor replaced or repaired. A coil still inside a window air conditioner, and a car's condenser, are defined differently. Ask before you buy a loose coil.

Loose catalytic converters have extra paperwork. See **Catalytic converter handling and records**.

If a law enforcement officer gives the yard a written hold on metal they believe is stolen, do not process or ship that metal. Ask a manager and follow the notice.
`,
    }),
    guide({
      id: id("11"),
      title: "Helping pull-a-part customers",
      category: "Pull-a-Part Yard",
      summary: "Point people to the right car and keep them clear of equipment. No prices on this page.",
      sortOrder: 10,
      general: true,
      body: `
This is general yard practice. Mahaffey's prices, tool rules, and hours are whatever a manager or the signs say. Do not quote a price from memory if you are not sure.

## Finding a car

1. Ask what year, make, and model they need, or what part.
2. Look it up. Staff use **Junk Yard Cars**. The public list is **Public Inventory**, which customers can also open without a password.
3. If the staff record or the yard map has a location, walk them toward that area. If the location is blank, say so and ask a coworker. Do not invent a row.
4. **Scan vehicle tag** on Junk Yard Cars reads the tag if the car has one.

## Tools

The yard decides what customers may carry in. Do not make up a tool list. If someone asks, send them to the gate or a manager. Stop anyone using a torch, a saw, or another tool the yard has not allowed. Cutting rules are in **Torch, saw, and cutting safety**.

## Safety for people walking the yard

- Customers stay clear of loaders, forklifts, and the crusher. The same swing-zone rules as the PPE guide apply to them.
- Point out sharp metal, glass, and cars that are stacked or leaning.
- Nobody works under a car that is not sitting on proper stands. A bumper jack is not a place to climb under.
- Fluid, batteries, and open fuel stay with the yard's process. Customers do not drain a tank onto the ground.
- If someone is hurt, get a manager and call for help. Do not move them unless the area is unsafe.

## What this app is for while they are here

**Issue $2.00 Gate Pass** and **Core Refund** are buttons on **Junk Yard Cars**. Use them only the way you were shown. The public **Parts Prices** page is the price list customers can open. If a price on that page looks wrong, tell a manager. Do not change it unless that is your job.
`,
    }),
    guide({
      id: id("12"),
      title: "Forklift and loader spotter basics",
      category: "Equipment",
      summary: "How to spot, and where not to stand.",
      sortOrder: 10,
      general: true,
      body: `
A spotter watches the path and signals the operator. This page does not train you to drive the machine. Only people the yard has trained operate a forklift or a loader.

## Before the machine moves

1. Agree on the signals: stop, come ahead, turn left, turn right. Keep them simple.
2. One spotter talks to that operator. Extra people waving is how someone gets hit.
3. Look at the path: people, jacks, low lines, soft ground, and the crusher.

## Where the spotter stands

- Where the operator can see you. If you lose eye contact, the machine stops until they can see you again.
- Not between the machine and a wall, a truck, or a stack.
- Not in the swing of the loader.
- Not under the forks, the bucket, or any load in the air.
- Not behind a machine that is backing, unless you are far enough to the side to be seen and you have a way out.

**Stop** means stop, even if you think the operator is being too careful.

No phone while you are spotting. Hi-vis clothing so you can be seen. Horns and backup alarms mean other people should stay clear too.

Do not ride on the forklift or in the bucket. Do not walk a load across the yard by holding it with your hands while the machine drives.

If the horn, the brakes, or the backup alarm do not work, the machine stays parked and a manager is told. **Fleet & Tools** in the app is where equipment service is tracked. It does not replace a daily look at the machine.
`,
    }),
  ];
}
