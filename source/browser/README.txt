CUBE ENGINE
Plays content on the half-cube LED room, a bit like Igloo Core Engine.
The ceiling, wall and floor are treated as one canvas. You stack layers on it.

WHAT YOU NEED
- Python 3 (python.org). Tick "Add python.exe to PATH" when installing.
- Google Chrome (Microsoft Edge also works).
- The three cube displays connected, plus a normal monitor for the control panel.

START
1. Double-click start-engine.bat. The control panel opens.
2. Setup tab: press "Detect displays" and allow Chrome to manage windows on all your displays.
   Check which display is the ceiling, the wall and the floor.
3. Press "Open cube windows". One window opens on each cube display.
4. Press "Fullscreen all". Chrome only allows one window to go fullscreen per click,
   so press it once for each window that is not fullscreen yet (up to three times).
   With chrome-policies.reg merged (see below) they all go fullscreen on their own.
To stop, press "Close cube windows" and close the small "Cube Engine server" window.

THE CANVAS
The middle of the Canvas tab shows the room unfolded: ceiling at the top, wall in the middle, floor at the bottom.
It is a small live copy of what is on the cube.
- Press a name in the library to show it on its own.
- Press "+ Add" to stack it on top of what is already there.
- Drag a picture, video or web page box in the preview to move it. Drag a corner to resize it.
  Boxes snap to the edges of the wall, floor and ceiling. They can fold across the corners.
- The Layers list on the right sets the order. Top is in front. Untick a layer to hide it.
- Save the canvas as a session and load it again later from the list under the preview.
The canvas you leave the engine with comes back next time it starts.

3D MODELS
Put GLB, glTF, OBJ, FBX, STL or PLY files in content\3d. GLB works best.
Showcase mode: the model floats in front of the viewer.
  Drag in the preview to turn it. Scroll to move it closer or further.
  Size, Height and Distance sliders place it. "Turn slowly on its own" spins it.
Walk through mode: for buildings and digital twins, at real scale.
  Click the preview, then W A S D to move, Q and E or the arrow keys to turn, R and C to go up and down.
  An Xbox controller plugged into the cube PC also works. Left stick moves, right stick turns, triggers go up and down, A resets.
Add a 360 image under a model and choose Lighting "From 360 layer" to light the model with it.
Animated GLB models play their animations automatically.

360 AND PANORAMAS (TRUE PERSPECTIVE)
Anything in content\360 is drawn from the sweet spot across the wall, floor and ceiling,
so it lines up across both corners like Igloo's True Perspective.
- Full 360 pictures and videos (2:1, equirectangular) fill the whole room.
- Wider panoramas, such as a phone panorama, are worked out from their shape.
  A picture 6 times wider than it is tall covers 360 degrees across and 60 up and down. The rest stays black.
- If the guess is wrong, change "Covers across" and "Covers up/down" in Parameters.
- Turn and Tilt line the picture up with the room.

360 VIDEOS FROM YOUTUBE
The engine cannot play YouTube directly. YouTube does not let other pages read its video frames,
which is what wrapping a video round the room needs. Use the original video file instead:
- Videos you uploaded yourself can be downloaded in YouTube Studio.
- Many 360 creators offer a download link, or will send the file if you ask.
Put the MP4 in content\360. Choose the highest resolution you can get (4K or more looks best on the cube).

ADDING CONTENT
Put files in the content folder, then press Refresh in the control panel.
  content\3d       3D models
  content\360      360 videos and images (2:1 equirectangular)
  content\flat     normal videos and images
  content\slides   one folder per slideshow, images named in order (01.png, 02.png ...)
  content\cube     interactive cube builds (.html)
  content\web      web pages (.html) and website shortcuts (.url)
To add a website, drag the address from Chrome into content\web. Windows makes a .url shortcut.
Videos play best as H.264 MP4. Web pages show on the wall only.

KEYS (in the control panel)
Space       play or pause the selected or top video
Left/Right  previous or next slide
T           test pattern
Delete      remove the selected layer (when the preview is selected)

PERMANENT CUBE PC (NO CLICKS)
1. Right-click chrome-policies.reg and choose Merge (needs administrator).
   Chrome then lets the engine open its windows fullscreen with sound, with no clicks.
   Check it worked at chrome://policy
2. In Setup, tick "Open the cube windows automatically when the engine starts".
3. Double-click autostart-on.bat so the engine starts when Windows signs in. autostart-off.bat undoes it.

FIRST TIME: CHECK THE SURFACES
Press "Test pattern". Each surface shows its name and an arrow pointing towards the wall.
The grid lines should run straight across both corners.
If a surface is upside down or mirrored, fix it in the Setup tab.

ROOM SIZE
The room size starts as an estimate (wall 8 m x 2.25 m, floor 4.5 m deep).
Measure the LED surfaces and enter the real values in the Setup tab.
360 content, 3D models and cube builds use them to get the perspective right.

PERFORMANCE
Each cube window draws only its own surface. Videos are decoded once by the wall window and shared.
Nothing is redrawn while the picture is still, so images and slides cost almost nothing.
Setup > Performance sets how hard the graphics card works:
  Best quality  full resolution, smoothing, soft shadows
  Balanced      wall at 75%, floor and ceiling at 60%, smoothing, simple shadows (default)
  Fastest       wall at 50%, floor and ceiling at 40%, no smoothing, no shadows
Changes to smoothing take effect when the cube windows are opened again.

ONE OUTPUT INSTEAD
If a machine only has one output for the whole cube, choose "One output, tiled" in Setup.
The H9 then has to crop that output into the three surfaces. Setup lists the crop values.
