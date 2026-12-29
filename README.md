# Galactic Dating System

Give your Dropnauts campaign a calendar. Click the date beside the speed controls to see when past events happened.

- One minute of simulation time advances the calendar by one hour. A day takes 24 minutes.
- Move the date to either side of the speed controls, use the movable card, or hide it.
- Set the starting year, day length and date format under Settings > Mods.
- Try experimental date labels in History, earlier colony reports and individual planet news. Some timestamps retain their original format.

## Seed-based starting dates

Your campaign seed now picks a starting date within the configured year. The same seed and year always give the same date. The clock still starts at midnight and a day still lasts 24 simulation minutes by default.

**Existing campaigns** will show new dates for retained events. To keep January 1 as the starting date, turn off **Starting date from campaign seed** under Settings > Mods > Galactic Dating System. This changes displayed dates only. Your elapsed campaign time stays the same.

## Calendar returns to the top bar

When resource counters expand, GDS can switch to a movable card. It now checks for room as the counters shrink, so you no longer need to resize the window to bring the clock back. Your selected side, campaign dates and save data stay the same.

After updating, allow **Run code** again and select **Reload mods**. For a manual install, extract GDS-0.1.4.zip into the Dropnauts mods folder and replace the previous local.gds folder.

The fixed-width recovery test passed offline. Combined Steam testing on build 27749666 covered startup, quickload and both clock positions. Live co-op and in-game fixed-width recovery remain unverified.

![Galactic Dating System](GDS.jpg)

