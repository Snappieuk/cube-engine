ENGINE³ (DESKTOP APP)
Plays content across any set of screens: LED rooms, curved walls, video walls and monitors.
All the screens are one canvas, shown in one borderless window across the displays.

START
1. Unzip this folder somewhere you can write to, such as the Desktop or C:\Engine3.
2. Double-click "Engine3.exe". Windows may warn that the app is unrecognised.
   Choose "More info" then "Run anyway" (the app is not code-signed).
3. Press "Open canvas". The engine finds the displays and covers them with one window.
   The first time, check the Setup tab to make sure the ceiling, wall and floor are the right displays.
4. Pick something from the library.
To close the canvas, press "Close canvas". Closing the control window quits the app.

DISPLAY SETUP
Setup > Display setup has two tabs.
Basic picks a layout and a few settings:
- Room, the wall wraps round three sides: an open-fronted box. The wall wraps round the left, back and right as one strip,
  and the ceiling and floor have their own outputs. The shape comes from the resolutions.
  Wall outputs sets how many displays the strip uses (1 to 4). It is split evenly across them,
  so one display can cover part of a side and part of the back. Each wall output is one display
  everywhere: one row in Displays, one in Screen orientation and one step in Mapping.
- Room, one back wall: the wall output is just the back wall.
- Screens side by side: 1 to 6 monitors in a row, turned in if you like.
- Curved or split wall: wall parts, how far it curves, floor and ceiling.
Advanced is a 3D model of the screens that you can reshape freely:
- Click a screen to pick it. Drag the arrows to move it, or switch to Turn to rotate it.
- Turn buttons (or Q and E over the model, Shift for 90°) spin the picked screen. Face sets upright, ceiling or floor.
- Picture rotates or mirrors what the screen shows on its display.
- Width, Height and Bend are in the panel. Fine-tune holds exact numbers and "Cut to" for curved walls.
- Content shows the live canvas on the model. Drag the bar under the model to resize it.
- The yellow ball is the viewer. 360 pictures and 3D look right from there.
Changing anything in Advanced makes the layout custom. Picking a Basic layout replaces it.
Next to each display, choose which part of it a screen uses, for one output split between screens.
Then assign the displays (or press "Assign automatically").
Volume pages such as Starfall Lake were made for the older one-wall layout and do not run on the new setups yet.

3D VIEW
The Canvas tab's Flat / 3D switch shows the canvas on the screens in 3D.
- Content: click and drag on a screen as if it were the real one. With the top bar on Interact,
  clicks reach web pages, games, slides and videos, and dragging looks round a 360.
  On Arrange (or with the canvas closed) dragging moves and resizes things instead.
- Screens: pick and move the screens themselves.
Drag empty space to look round the model. Scroll to zoom.

UPDATES
Engine³ updates itself from github.com/Snappieuk/cube-engine.
- It checks soon after starting and then every hour. Setup > Updates > "Check by itself" turns that off.
- Setup > Updates > "Check for updates" checks straight away.
- Updates download in the background. Nothing changes until you press the orange button in the top bar,
  "Reload to update" (most updates, a few seconds) or "Restart to update" (changes to the app itself).
- If an updated engine fails to start, the previous one comes back after 30 seconds by itself.
- Downloaded updates are kept in the data folder under "updates".

PANELS
« on the Library header folds the library away. » on the Layers header folds layers, cues and parameters away.
Click the folded strip's arrow to bring a panel back. Both are remembered.

UNDO
Ctrl+Z undoes and Ctrl+Y (or Ctrl+Shift+Z) redoes changes to the canvas and the display setup.
It works in the control panel and on the canvas window.

WINDOWS DISPLAY SETTINGS
Set Scale to 100% on every display the canvas uses. A window spanning displays with different scaling can look wrong.
The arrangement of the displays does not matter. The engine reads where each one is.

WHERE THINGS ARE KEPT
A "data" folder is created next to Engine3.exe the first time it runs:
  data\content    your 3D models, 360 videos, pictures, slides, web pages and volume pages
  data\sessions   saved canvases
  data\config.json settings
If the app cannot write next to itself, it uses Documents\Engine3 instead. A Documents\Cube Engine folder from an older version is renamed to Engine3.
Setup > Desktop app > "Open the content folder" opens it.

THE CANVAS
- Press a name in the library to show it on its own. Press "+" to stack it on top as a layer.
- Drag boxes in the preview to move them. Drag a corner to resize. They snap to the surface edges and can fold across the corners.
- Layers on the right set the order. Top is in front.
- Save the canvas as a session from the bar under the preview.

MORE LAYERS
"+ Add" also adds these straight onto the canvas:
- Text: a title or label. Type the words in Parameters, drag the box in the preview to place it on any surface.
  Size 0% makes the words as big as the box allows. Panel puts a dark box with an accent line behind them.
- Colour or gradient: a background, or a wash over other layers at a lower opacity.
- Camera or capture card: webcams and HDMI capture cards. Choose 360° for a 360 camera in webcam mode.
- Window or screen: shows any open window or a whole screen live, for example PowerPoint in slide show.
  Keep the window open and not minimised.

ADJUSTING A LAYER
Pictures, videos, 360s, cameras, screens, web pages and text have an Adjust section in Parameters:
brightness, contrast, saturation and hue. Flat layers can also be cropped, and have a chroma key that makes
one colour see-through, for a green or blue screen. "Reset adjustments" puts it all back.

CUES (A RUNNING ORDER)
The Cues panel is a list of moments in the show. Set up the canvas, then press "+ Cue" to remember it.
Build a cue for each part of the session. "Update" replaces the selected cue with the canvas as it is now.
GO shows the selected cue. Double-click a cue to show it. Each cue fades through black or cuts.
A presentation clicker, Page Down and Page Up step through slides first, then move to the next or previous cue.
"Next after" runs the next cue on its own after that many seconds. With "Loop to the start" on the last cue,
the room runs as a looping display. Cues are saved with the canvas and in sessions.

CONTENT BROWSER
The Content tab shows everything in the content folder as pictures, sorted into folders down the side.
Search, sort by name, date or size, and select an item to see its details.
Double-click shows it on the canvas. The buttons below add it as a layer, rename it, move it to another folder,
show it in File Explorer or delete it. Deleted items go to the Recycle Bin.
Layers on the canvas follow an item when it is renamed or moved.

ADDING CONTENT
Press "+ Add" at the top of the library, or drag files from File Explorer onto the control window.
- Files from this computer: pictures, videos, 3D models and web pages. Each one goes into the right folder by itself.
  A picture or video twice as wide as it is tall goes in as 360. Everything else goes in as flat.
  For a glTF or OBJ model, select it together with its textures and .bin or .mtl files.
- PowerPoint or PDF: each slide becomes a picture, so animations, transitions and videos inside slides are not kept.
  PowerPoint files need PowerPoint (or LibreOffice) on this PC. A PDF works without either.
- Web page and YouTube video: the link is saved in the library, so it is there next time.
If one file is added, it also goes straight onto the canvas.

POWERPOINT TEMPLATE FOR THE WHOLE ROOM
"+ Add" > "PowerPoint template: room, wrap-around" makes a PowerPoint file shaped like the whole room, unfolded.
The top part of each slide is the ceiling, the middle strip is the wall and the bottom part is the floor.
The template is made to match the room size in Setup. Enter the real measurements first.
It has layouts for a title, a section divider, points on the wall, ceiling and wall, wall and floor,
all three surfaces together, and a full-room picture. Every layout puts something on the ceiling as well.
Content on the ceiling and floor reads the right way up for someone facing the wall.
The first slide is a hidden guide that shows where each surface is. Hidden slides are never shown on the screens.
Add the finished file with "+ Add" > "PowerPoint or PDF". The engine sees the shape and spreads it over the whole room.
Ordinary 16:9 presentations go on the wall (or the main screen of a row).
The template works for any display setup: its slide shape, layouts and text sizes follow the screens.
Slides are rendered at the full width of the setup, so a slide across every screen stays sharp.
"Slides example" in the Slides section of the library shows the template on the screens.

USING THE MOUSE ON THE CANVAS
The switch in the top bar sets what the mouse does on the canvas. M on the canvas flips it too.
- Interact: clicks go to the content. Web pages and games take clicks and typing. Click slides to go on
  (right-click goes back) and click a video to play or pause it. Drag to look round a 360 or turn a 3D model.
- Arrange: drag any item to move it, web pages included. Scroll over it to resize it. Nothing reaches the content.
The Capture / Drag switch in the top bar (or Ctrl+L on the canvas) sets how you look round 360 content.
On Capture, 360 content (360 video and images, 360 pages and games, 3D models) works like a first-person game:
click into the canvas and the mouse is captured. On Drag, the mouse stays free and you drag to look. Moving it turns the view, a click goes to the content at the
crosshair in the middle of the main screen, and Esc lets go. Right-drag also turns the view.
The turning happens in Engine³, so games carry on exactly as they were made. Keys go to the game or page in front.
I on the canvas shows or hides stats: frame rate, and for each video its size, how much is buffered and dropped frames.
Page Down, Page Up and the arrow keys (or a presentation clicker) step through slides and cues.
Escape hides the canvas and brings the control panel back. Open canvas or Ctrl+Alt+C shows it again,
with everything still running. Shift+Esc sends Escape to a game or page that needs it.

THE LIBRARY
Click a section heading (3D models, 360°, Slides...) to fold it away. « at the top folds the whole library
into a thin strip, for a bigger preview. Both are remembered.

WEB PAGES
Press "+ Web page" and type an address, or put .html files or .url shortcuts in data\content\web.
The app draws the page onto the canvas, so it can go on any surface, even across the corners.
Click and type on it on the screens themselves. Back, Forward, Reload and the address are in Parameters.
The page is drawn at the full resolution of the screens it covers, even across every screen.
Zoom in Parameters makes the text and pictures on the page bigger.

3D MODELS
Put GLB, glTF, OBJ, FBX, STL or PLY files in data\content\3d.
Showcase mode floats the model in front of the viewer. Drag in the preview to turn it, scroll to zoom.
Walk through mode is for buildings at real scale. Click the preview, then W A S D to move and Q E to turn.
An Xbox controller plugged into the PC also works.

360 AND PANORAMAS
Anything in data\content\360 is drawn with true perspective from the sweet spot across all three surfaces.
Panoramas that do not cover the whole view are detected from their shape. Adjust "Covers across" and "Covers up/down" if needed.

360 WEB PAGES AND IGLOO GAMES
Pages that draw their own 360 picture, like the Igloo games, play on the screens in true perspective.
Put the game's .html file (or a .url shortcut to it) in data\content\360, or drag it onto the control window.
The engine runs it in Igloo mode (it adds ?mode=igloo to the address) hidden behind the canvas, and wraps its
picture round every screen like a 360 video.
Clicks on the screens go to the game at the right point of its picture, so its buttons and panels work as they do
on the Igloo. Keys go to the game too. Turn and Tilt in Parameters line it up with the room.
Any web page layer can be switched between "Flat page" and "360 page" in Parameters.
Detail: Low 2048 x 1024, Standard 3072 x 1536, High 4096 x 2048, Max 7680 x 3840 (the Igloo's own size).
Higher detail is sharper and needs a stronger graphics card.
The games launcher works too, from the GitHub Pages site or a copy of Built-Games:
"+ Add" > "Web page", paste https://bfc-chrisgreen.github.io/igloo-content/ and it is added as a 360 page
called "Igloo games" (and saved in the 360 section of the library). Pick a game in the launcher and it opens in
the same layer. Its "All games" button goes back to the launcher. The PC needs to be online for the Pages site.
The Igloo Remote works as it does on the Igloo, if its relay is running on the same PC.
Desktop app only.

YOUTUBE 360
Press "+ YouTube" and paste the link of a YouTube video.
The engine plays it through YouTube's normal embedded player, hidden behind the canvas, and draws it across the screens with true perspective.
Adverts play the same as on YouTube. They show flat on the wall, and the 360 video takes over the room when they finish.
The video's title replaces the layer name once it starts.
The preview in the control panel shows the video live, in step with the screens, while the canvas is open.
Format in Parameters:
- Auto looks at the picture a few seconds into the video and works out whether it is a cubemap or equirectangular. Use it first.
- 360 (16:9) is YouTube's cubemap. Most 360 videos stream in this format.
- 360 (2:1) is the classic equirectangular format.
- 3D 360 and 3D 360 (16:9) are for stereo videos. The engine shows the left eye.
  YouTube sends 3D 360 videos as two cubemaps side by side, each turned a quarter turn. Auto spots this.
- Turn rotates the picture by quarter turns, if a video still comes out on its side or upside down.
- Non-360 plays an ordinary video as a flat layer you can place anywhere.
If the picture looks folded or doubled, choose the format by hand.
Play, Pause, Restart, the seek bar, Mute and Volume control the YouTube player.
Videos whose owner has blocked embedding will not play, and the error from YouTube shows in Parameters.
The PC needs to be online. YouTube only works in the desktop app, not in the browser version of the engine.

A PC THAT ONLY RUNS THE SCREENS
Setup > Desktop app:
- "Start Engine³ when Windows starts"
- In Output, "Open the canvas window when Engine³ starts"
Together the room comes up on its own after a restart, with no clicks.

CONTROL FROM A TABLET OR LAPTOP
Setup > Desktop app > tick "Allow a tablet or laptop on the network to use this control panel", then restart the app.
The Setup tab shows the address to open on the other device. Windows Firewall may ask to allow Engine³ the first time.

MAPPING
Use mapping when the picture does not sit exactly on a screen, or a curve or frame hides part of it.
Setup > Mapping > "Start mapping" goes through the displays one at a time, with the canvas open.
A wall that wraps round three sides is mapped as one display: its four corners and outline cover all three sides.
1. Edges: the screen shows a yellow border where its picture ends. Drag the corners in the panel
   until that border sits on the real edges.
2. Hidden parts: if part of the screen is missing, click round the part that is really there.
   Everything outside is blacked out.
Press Next to skip a step. Escape leaves mapping. Setup lists what is mapped on each screen and can reset it.

360 SHARPNESS
YouTube 360s are played in a large hidden player and asked for their best quality, so 4K or 8K uploads come through.
A 360 spreads its picture right round you, so even a 4K 360 is softer than 4K on one screen.
Curved and mapped screens draw 360s at the sharpness their pixels need.
Setup > Performance "Best quality" draws at full resolution. Balanced draws at 75%.
Setup > Performance > YouTube quality sets the most YouTube may send (4K by default). Lower it if YouTube stutters.

FIELD OF VIEW (360 LAYERS)
100% is true perspective: things are the size they would really look from the sweet spot.
Higher fits more of the 360 picture onto the screens. On a row of monitors the Igloo games look far too close
at 100%, because the screens cover much less of your view than the Igloo does. Auto handles this:
360 pages on anything but a room with three walls fit about as much as the Igloo shows.
Drag on a 360 page on the canvas to turn it. A click still goes to the game.

PREVIEW
The preview runs YouTube, 360 pages, cameras and screens by itself while the canvas is closed.
When the canvas opens, the preview shows the canvas's picture instead.
