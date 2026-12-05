ENGINE³ (DESKTOP APP)
Plays content across any set of screens: LED rooms, curved walls, video walls and monitors.
All the screens are one canvas, shown in one borderless window across the displays.

START
1. Unzip this folder somewhere you can write to, such as the Desktop or C:\Engine3.
2. Double-click "Engine3.exe". Windows may warn that the app is unrecognised.
   Choose "More info" then "Run anyway" (the app is not code-signed).
3. Open the Settings tab. Pick the layout closest to your screens, then press "Assign automatically"
   and check each screen is on the right display.
4. Press "Open canvas". One window covers the displays.
5. Pick something from the library on the left.
To close the canvas, press "Close canvas". Closing the control window quits the app.

HELP
The Help tab in the app explains every part: layers, steps, mapping, visuals, web pages, 3D models and the shortcuts.
It is kept up to date with the app, so this file only covers what you need before the app is running.

WINDOWS DISPLAY SETTINGS
Set Scale to 100% on every display the canvas uses. A window spanning displays with different scaling can look wrong.
The arrangement of the displays does not matter. The engine reads where each one is.

WHERE THINGS ARE KEPT
A "data" folder is created next to Engine3.exe the first time it runs:
  data\content     your 3D models, 360 videos, pictures, slides, web pages and volume pages
  data\sessions    saved canvases
  data\config.json settings
If the app cannot write next to itself, it uses Documents\Engine3 instead. A Documents\Cube Engine folder from an
older version is renamed to Engine3.
To move to a new copy of the app, copy the "data" folder across.

UPDATES
Engine³ updates itself from github.com/Snappieuk/cube-engine.
- It checks soon after starting and then every hour. Settings has a switch to turn that off, and a button to check now.
- Updates download in the background. Nothing changes until you press the button in the top bar:
  "Reload to update" (most updates, a few seconds) or "Restart to update" (changes to the app itself).
- If an updated engine fails to start, the previous one comes back after 30 seconds by itself.

IF IT RUNS SLOWLY
The Performance tab shows how fast the canvas is drawing and what is costing the most.
"Copy report" puts the numbers on the clipboard to send to whoever looks after the app.
Settings has three quality choices: Best quality, Balanced and Fastest.

A PC THAT ONLY RUNS THE SCREENS
In Settings, turn on starting with Windows, and opening the canvas window when the app starts.
Together the room comes up on its own after a restart, with no clicks.

CONTROL FROM A TABLET OR LAPTOP
In Settings, allow other devices on the network to use the control panel, then restart the app.
Settings then shows the address to open on the other device. Windows Firewall may ask to allow Engine³ the first time.
