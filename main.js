// stop emscripten from doing its shit
const eventListeners = new Map();	// eventListeners.get(dom)[eventType] = [ [addEventListenr's call args], ...];

// This is just gonna override for window,
// but the underlying code is extensible to all DOM types,
// You would only need to insert the function into each one's prototype.
// Until then, only `eventListeners.get(window)` will be present.
const oldWindowAddEventListener = window.addEventListener;
window.addEventListener = function(eventType, ...args) {
	let listenersForThis = eventListeners.get(this);
	if (!listenersForThis) {
		listenersForThis = {};
		eventListeners.set(this, listenersForThis);
	}
	listenersForThis[eventType] ??= [];
	const listenersForType = listenersForThis[eventType];
	listenersForType.push(Array.prototype.slice.call(args));	// pushes [func, opts, ...]
	oldWindowAddEventListener.call(this, eventType, ...args);
};

const arrayseq = (a,b) => {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; ++i) {
		if (a[i] !== b[i]) return false;
	}
	return true;
};

const oldWindowRemoveEventListener = window.removeEventListener;
window.removeEventListener = function(eventType, ...args) {
	oldWindowRemoveEventListener.call(this, eventType, ...args);

	// if we find a matching entry then erase it
	const listenersForThis = eventListeners.get(window);
	if (!listenersForThis) return;

	const listenersForType = listenersForThis[eventType];
	if (!listenersForType) return;

	// remove any that match
	for (let i = listenersForType.length-1; i >= 0; --i) {
		const listener = listenersForType[i];
		if (arrayseq(listener, args)) {
			listenersForType.splice(i, 1);
		}
	}

	// remove the field if all are gone
	if (!listenersForType.length) {
		delete listenersForThis[eventType];
	}
};

// only works on window , sicne window is the only thing I've installed the above traps on.
const removeAllElemEventListeners = (elem, eventTypes) => {
	const listenersForThis = eventListeners.get(elem);
	if (!listenersForThis) return;
	eventTypes.forEach(eventType => {
		const listenersForType = listenersForThis[eventType];
		if (listenersForType) {
			// test in reverse-order so if we remove in reverse-order we don't invalidate this iterator
			for (let i = listenersForType.length-1; i >= 0; --i) {
				const listener = listenersForType[i];
				elem.removeEventListener(eventType, ...listener);
			}
			delete listenersForThis[eventType];
		}
	});
};


import {addPackage, loadDistInfoPackageAndDeps, removeFromParent} from '/js/util.js';
import {packageNames} from '/js/lua-packages.js';
import {newLua} from '/js/lua-interop.js';
import {A, Br, Button, Canvas, Div, Img, Input, Option, Select, Span, TextArea} from '/js/dom.js';

const urlparams = new URLSearchParams(location.search);

// TODO
// for now I'm throwing it all in /
// if you keep putting it in root then ... folders /dev /home /proc /tmp already exist ...
// .. and i'm sure other problems too
// TODO put it in /opt or somewhere
const luaPkgRoot = '/';

let runpkgname = urlparams.get('pkg');
let rundir = urlparams.get('dir');
let runfile = urlparams.get('file');
let runargs = urlparams.get('args') || '';	//store it in JSON

let editmode = !!urlparams.get('edit');
if (!runfile || !rundir) {
	rundir = 'gl/tests';
	runfile = 'test_tex.lua';
	editmode = true;
}
if (rundir) {
	// make sure rundir starts with /
	if (rundir.substr(0, 1) != '/') rundir = '/' + rundir;
	// make sure rundir doesn't end with /
	if (rundir.substr(-1) == '/') rundir = rundir.substr(0, rundir.length-1);
}

// Now that I'm defer-loading at least the packages through the GUI (still can't get to Lua doing it cuz I'd have to async/await the entire Lua C function set)
// Now I need the package-name as well, and if it's not provided, assume it's the run dir
if (!runpkgname) {
	runpkgname = rundir.substr(1).split('/')[0];
}

/* progress so far
rundir='sdl/tests'; runfile='events.lua';
rundir='sdl/tests'; runfile='minimal.lua';
rundir='gl/tests'; runfile='test_es.lua';				-- WORKS README
rundir='gl/tests'; runfile='test_es_directcalls.lua';	-- WORKS README
rundir='gl/tests'; runfile='test_tex.lua';				-- WORKS README
rundir='gl/tests'; runfile='test_gl1.lua';				-- needs emscripten's gl 1 legacy mode to even compile (its bugged, link errors when you enable it)
rundir='gl/tests'; runfile='pointtest.lua';
rundir='gl/tests'; runfile='info.lua';
rundir='gl/tests'; runfile='test_uniformblock.lua';
rundir='line-integral-convolution'; runfile='run.lua';		-- WORKS README
rundir='rule110'; runfile='rule110.lua';					-- WORKS README
rundir='fibonacci-modulo'; runfile='run.lua';				-- WORKS README
rundir='n-points'; runfile='run.lua';						-- WORKS README
rundir='n-points'; runfile='run_orbit.lua';					-- WORKS README
rundir='geographic-charts'; runfile='test.lua';				-- starts up, but gets some gl error
rundir='prime-spiral'; runfile='run.lua';					-- WORKS README
rundir='lambda-cdm'; runfile='run.lua';						-- WORKS README
rundir='seashell'; runfile='run.lua';						-- WORKS README ... I had to scale down the mesh from 2000x2000 to 200x200 or it ran too slow to finish ... TODO needs menubar support
rundir='SphericalHarmonicGraphs'; runfile='run.lua';		-- very slow (didn't finish)
rundir='metric'; runfile='run.lua';							-- fails, uses GL_TEXTURE_1D
rundir='sand-attack'; runfile='run.lua';					-- WORKS with ["sdl=2", "gl=OpenGLES3", "nosound", "nodemo", "skipCustomFont", "skipHighScores"]
rundir='surface-from-connection'; runfile='run.lua';		-- WORKS README ... but slow
rundir='mesh'; runfile='view.lua'; cmdline=['meshes/cube.obj'];	-- WORKS README
rundir='sphere-grid'; runfile='run.lua';					-- WORKS README
rundir='topple'; runfile='topple-glsl.lua';					-- WORKS README
rundir='topple'; runfile='topple-gpu-display.lua'; but through cl-cpu ... but webgl doesn't support compute kernels or multithreading so it'd be software-driven ... so it'd be way too slow ...
rundir='topple'; runfile='topple-gpu-3d-display.lua'; but through cl-cpu
rundir='earth-magnetic-field';								-- TODO running out of memory ...
rundir='VectorFieldDecomposition';							-- TODO doesn't run
rundir='geo-center-earth';									-- TODO ... ?
rundir='chess-on-manifold';									-- TODO running out of memory ...
rundir='numo9'; runfile='run.lua';							-- I forgot the latest problem
rundir='chompman'; runfile='run.lua';						-- TODO running out of memory
TODO tetris-attack
TODO zeta2d/dumpworld
TODO farmgame
TODO hydro-cl ... haha with opencl ...
TODO zeta3d / zetatron 3d metroidvania voxel
TODO nbody-gpu
TODO waves-in-curved space ... ?
TODO celestial-gravitomagnetics ... ?
TODO seismograph-stations ... ?
TODO gravitational-waves
TODO cfdmesh
TODO asteroids3d
TODO tacticslua
TODO inspiration engine
TODO glush demos
TODO ... solarsystem graph ... takes GBs of data ...
TODO black-hole-skymap, but the lua ver is in a subdir of the js ver ... but maybe i'll put the js vers on here too ...
*/






let stdoutTA;
let luaJsScope;

const luaPrint = s => {
	if (stdoutTA) {
		stdoutTA.value += s + '\n';
		stdoutTA.scrollTop = stdoutTA.scrollHeight;
	}
	console.log('#', s);	//log here too?
};
const luaPrintErr = s => {
	if (stdoutTA) {
		stdoutTA.value += s + '\n';
		stdoutTA.scrollTop = stdoutTA.scrollHeight;
	}
	console.log('#1>', s);	//log here too?
	//console.log(new Error().stack);	// nah, too many stderr:write's aren't real errors...
};

// lua = lua<->js interop layer
let lua = await newLua({
	print : luaPrint,
	printErr : luaPrintErr,
});
// lua.M = lua wasm lib
let M = lua.lib;
let FS = M.FS;
//debugging
window.lua = lua;
window.M = M;
window.FS = FS;

const downloadFile = (path, name) => {
	const data = FS.readFile(path, {encoding:'binary'});
	const blob = new Blob([data]);	//TODO {type:mimeType} based on extension or something idk
	const url = URL.createObjectURL(blob);
	//TODO URL.revokeObjectURL eventually / upon finish
	A({
		href : url,
		download : name,
	}).click();
};


const luaCmdHistory = [];
let luaCmdHistoryIndex = 0;



const refreshEditMode = () => {
	if (editmode) {
		fsDiv.style.display = 'block';
		titleBarDiv.style.display = 'block';
		taDiv.style.display = 'block';
		outDiv.style.display = 'block';
		rootSplit.setVisible(true);
	} else {
		fsDiv.style.display = 'none';
		taDiv.style.display = 'none';
		titleBarDiv.style.display = 'none';
		outDiv.style.display = 'none';
		rootSplit.setVisible(false);
	}
	app3DResize();
};

// edit button
A({
	innerText : '+',
	style : {
		position : 'absolute',
		top : '0px',
		right : '0px',
		height : '14px',
		width : '14px',
		background : 'Transparent',
		outline : 'none',
		textDecoration : 'none',
		color : '#ffffff',
		cursor : 'pointer',	//not by default for anchorss?
	},
	events : {
		click : e => {
			editmode = !editmode;
			refreshEditMode();	// refresh size
		},
	},
	appendTo : document.body,
});

let splitDragging;
class Split {
	static size = 2;

	constructor(args) {
		const thiz = this;
		this.dir = args.dir;
		this.onDrag = args.onDrag;
		this.divider = Div({
			style : {
				position : 'absolute',
				backgroundColor : '#ffffff',
				cursor : this.dir == 'horz' ? 'ns-resize' : 'ew-resize',
				zIndex : 1,
				userSelect : 'none',
			},
			events : {
				mousedown : e => {
					splitDragging = thiz;
				},
			},
			appendTo : document.body,
		});

		this.bounds = args.bounds || [0,0,1,1];
		this.offset = args.offset;
		this.L = args.L;
		this.R = args.R;

		this.refreshOffset();
	}

	setVisible(x) {
		this.divider.style.display = x ? 'block' : 'none';
		this.L?.setVisible(x);
		this.R?.setVisible(x);
	}

	dragMouse(x,y) {
		const [rectX, rectY, rectW, rectH] = this.bounds;
		if (this.dir == 'horz') {
			this.offset = y - rectY;
		} else if (this.dir == 'vert') {
			this.offset = x - rectX;
		} else {
			throw 'idk '+this.dir;
		}
		this.refreshOffset();
	}

	refreshOffset() {
		const childBounds = this.getChildBounds();
		this.refreshDom();
		this.onDrag(this, childBounds);
		this.L?.setBounds(...childBounds.L);
		this.L?.refreshOffset();
		this.R?.setBounds(...childBounds.R);
		this.R?.refreshOffset();
	}

	//called by refreshOffset after dragMouse and after ctor
	setBounds(...bounds) {
		this.bounds = [...bounds];
		this.refreshDom();
		const childBounds = this.getChildBounds();
		this.onDrag(this, childBounds);
		this.L?.setBounds(...childBounds.L);
		this.R?.setBounds(...childBounds.R);
	}

	//called upon resize
	resizeBounds(...bounds) {
		const f = this.offset / (this.dir == 'horz' ? this.bounds[3] : this.bounds[2]);
		this.bounds = [...bounds];
		this.offset = parseInt(f * (this.dir == 'horz' ? this.bounds[3] : this.bounds[2]));
		this.refreshDom();
		const childBounds = this.getChildBounds();
		this.onDrag(this, childBounds);
		this.L?.resizeBounds(...childBounds.L);
		this.R?.resizeBounds(...childBounds.R);
	}

	refreshDom() {
		const [rectX, rectY, rectW, rectH] = this.bounds;
		if (this.dir == 'horz') {
			this.divider.style.left = rectX+'px';
			this.divider.style.top = (rectY + this.offset)+'px';
			this.divider.style.width = rectW+'px';
			this.divider.style.height = Split.size+'px';
		} else if (this.dir == 'vert') {
			this.divider.style.left = (rectX + this.offset)+'px';
			this.divider.style.top = rectY+'px';
			this.divider.style.width = Split.size+'px';
			this.divider.style.height = rectH+'px';
		} else {
			throw 'idk '+this.dir;
		}
	}

	getChildBounds() {
		const [rectX, rectY, rectW, rectH] = this.bounds;
		if (this.dir == 'horz') {
			return {
				L : [
					rectX,
					rectY,
					rectW,
					this.offset-1,
				],
				R : [
					rectX,
					rectY + this.offset+1,
					rectW,
					rectH - this.offset - 1,
				],
			};
		} else if (this.dir == 'vert') {
			return {
				L : [
					rectX,
					rectY,
					this.offset-1,
					rectH,
				],
				R : [
					rectX + this.offset+1,
					rectY,
					rectW - this.offset-1,
					rectH,
				],
			};
		}
	}
}
window.addEventListener('mousemove', e => {
	splitDragging?.dragMouse(e.pageX, e.pageY);
});
window.addEventListener('mouseup', e => {
	splitDragging = undefined;
});

// resize uses this too
let fsDiv;
let makeFileDiv;
let taDiv;
let titleBarDiv;
let outDiv;
let stdinTA;
// store as pixel <=> smoother scrolling when resizing divider, store as fraction <=> smoother when resizing window ... shrug

let aceEditor;
let editorPath;
let editorFileNameSpan;
let editorArgsInput;
let editorSaveButton;
const editorRun = () => {
	editorSave();			// auto-save before run?
	const parts = editorPath.split('/');
	runfile = parts.pop();
	rundir = parts.join('/');
	runargs = editorArgsInput.value;
	doRun();
};
const editorSave = () => {
	FS.writeFile(editorPath, new TextEncoder().encode(
		aceEditor.getValue()
	), {encoding:'binary'});
	editorSaveButton.setAttribute('disabled', 'disabled');
};
const editorLoad = () => {
	let failed;
	try {
		const fileStr = new TextDecoder().decode(FS.readFile(editorPath, {encoding:'binary'}));
		aceEditor.setValue(fileStr);
		aceEditor.clearSelection();
	} catch (e) {		// TODO file went wrong ... what to do
		e = ''+e;
		M.printErr(e);	// or if this happens at init, is stdoutTA cleared shortly after?
		failed = true;
	}
	if (failed && !editmode) {
		editmode = true;
		refreshEditMode();
	}
	aceEditor.focus();
};

const fileInfoForPath = {};
let openedFileInfo;
const setEditorFilePath = path => {
	if (openedFileInfo) {
		openedFileInfo.titleDiv.style.backgroundColor = '#000000';	//reset
	}
	openedFileInfo = fileInfoForPath[path];
	if (openedFileInfo) {
		openedFileInfo.titleDiv.style.backgroundColor = '#003f7f';							//select

		// here reveal folder and all children
		let fileInfo = openedFileInfo;
		while (fileInfo) {
			if (fileInfo.childrenDiv) fileInfo.childrenDiv.style.display = 'block';
			fileInfo = fileInfo.parentFileInfo;
		}
	}

	if (editorPath) {
		editorSave();		// auto-save before changing files?
	}

	editorPath = path;
	editorFileNameSpan.innerText = editorPath;
	editorLoad();
};

const isDir = path => FS.lstat(path).mode & 0x4000;

// collect loading fileInfos here and clear them of disabled properties once the UI is finished loading them
let loadingFileInfos = [];
const enableAndClearLoadingFileInfos = () => {
	for (let fileInfo of loadingFileInfos) {
		fileInfo.fileDiv.style.removeProperty('pointer-events');
		fileInfo.fileDiv.style.removeProperty('background-color');
		fileInfo.fileDiv.style.removeProperty('cursor');
	}
	loadingFileInfos = [];
};

// path and arg, and fileInfo lookup
const onUploadForPath = (path) => {
	const fileInfo = fileInfoForPath[path];
	if (!fileInfo) {
		console.log("!!! fileInfoForPath["+path+"] failed !!! the UI won't reflect the upload !!!");
	}
	const onChangeCallbacks = [];
	const input = Input({
		type : 'file',
		events : {
			change : e => {
				const filesrc = e.target.files[0];
				const reader = new FileReader();
				reader.addEventListener('load', e => {
					const result = e.target.result;
					const newname = filesrc.name;
					const newpath = path == '/' ? ('/' + newname) : (path + '/' + newname);
					FS.writeFile(newpath, new Uint8Array(result), {encoding:'binary'});

					if (fileInfo) {
						makeFileDiv(newpath, newname, fileInfo);
						fileInfo.sortChildren();
					}
					// TODO will aceEditor screw up binary files if i select them + my auto-save-upon-changing-viewed-file ?
					//setEditorFilePath(newpath);		// set it as our current file too? or bad idea if it's a binary file ...
					enableAndClearLoadingFileInfos();
				});
				reader.readAsArrayBuffer(filesrc);

				// i'm sure there's a proper way to do this
				// I want it to trigger in order so
				if (onChangeCallbacks[0]) {
					onChangeCallbacks[0](e);
				}
			},
		},
	});
	input.click();
	return [input, onChangeCallbacks];
};

{
	fsDiv = Div({
		style : {
			position : 'absolute',
			display : 'none',
			zIndex : -1,
			backgroundColor : '#000000',
			color : '#ffffff',
			overflow : 'auto',
		},
		appendTo : document.body,
	});

	makeFileDiv = (path, name, parentFileInfo) => {

		//FS.chdir(path);

		const fileDiv = Div({
			style : {
				// disabled, until finishd loading
				pointerEvents : 'none',
				backgroundColor : 'grey',
				// hmm not working maybe cuz i set titleDiv cursor below?
				// can i give this property precedence over that one?
				cursor : 'wait',


				border : '1px solid #5f5f5f',
				borderRadius : '7px',
				padding : '3px',
			},
			appendTo : parentFileInfo ? parentFileInfo.childrenDiv : fsDiv,
		});

		const titleDiv = Div({
			appendTo : fileDiv,
		});

		const pathIsDir = isDir(path);
		const fileInfo = {
			path : path,
			name : name,
			isDir : pathIsDir,
			parentFileInfo : parentFileInfo,
			fileDiv : fileDiv,
			titleDiv : titleDiv,
			sortChildren : function(){
				const childrenDiv = this.childrenDiv;
				[...childrenDiv.children].sort((a, b) => {
					const aname = a?.fileInfo?.name || a.innerText || '';
					const bname = b?.fileInfo?.name || b.innerText || '';
					return aname.localeCompare(bname);
				}).forEach(node => {
					childrenDiv.removeChild(node);
					childrenDiv.appendChild(node);
				});
			},
		};
		loadingFileInfos.push(fileInfo);
		fileDiv.fileInfo = fileInfo;
		fileInfoForPath[path] = fileInfo;

		if (pathIsDir) {
			// if it's a dir then this holds all the children and turns display:none/block upon clikc
			const childrenDiv = Div({
				style : {
					marginLeft : '16px',
					display : path == '/' ? 'block' : 'none',
				},
				appendTo : fileDiv,
			});
			fileInfo.childrenDiv = childrenDiv;
			name = name.substr(0,1) == '/' ? name : '/' + name;
			try {
				if (path != '/dev' && path != '/proc') {	//giving exceptions from accessing them
					FS.readdir(path).forEach(f => {
						if (f != '.' && f != '..') {
							let chpath = path.substr(-1) == '/' ? path + f : path + '/' + f;
							makeFileDiv(chpath, f, fileInfo);
						}
					});
					fileInfo.sortChildren();
				}
			} catch (e) {
				console.log('for path', path, 'thought it was a dir but it wasnt:', e);
			}

			titleDiv.style.cursor = 'pointer';
			titleDiv.addEventListener('click', e => {
				if (childrenDiv.style.display == 'none') {
					childrenDiv.style.display = 'block';
				} else {
					childrenDiv.style.display = 'none';
				}
			});
		} else {
			titleDiv.style.cursor = 'pointer';
			titleDiv.addEventListener('click', e => {
				setEditorFilePath(path);
			});
		}
		titleDiv.innerText = name;	//update name if it's a dir

		// captured path
		const onUpload = () => {
			onUploadForPath(path);
		};

		const onDownload = () => {
			downloadFile(path, name);
		};

		const onNewFile = () => {
			const newname = prompt('File Name:', '');
			if (!newname) return;

			const newpath = path == '/' ? ('/' + newname) : (path + '/' + newname);
			FS.writeFile(newpath, '', {encoding:'binary'});
			makeFileDiv(newpath, newname, fileInfo);
			fileInfo.sortChildren();
			setEditorFilePath(newpath);			//auto-open?
			enableAndClearLoadingFileInfos();
		};

		const onNewFolder = () => {
			const newname = prompt('File Name:', '');
			if (!newname) return;

			const newpath = path == '/' ? ('/' + newname) : (path + '/' + newname);
			FS.mkdir(newpath);
			makeFileDiv(newpath, newname, fileInfo);
			fileInfo.sortChildren();
			enableAndClearLoadingFileInfos();
		};

		const onDelete = () => {
			if (pathIsDir) {
				FS.rmdir(path);	// can we rmdir empty dirs? nope.
			} else {
				FS.unlink(path);
			}

			// remove from children ...
			parentFileInfo?.childrenDiv.removeChild(fileInfo.fileDiv);

			if (editorPath == path) {
				 // TODO what to set the editor path to if we delete the current file?
			}
		};

		const cmds = [];
		if (pathIsDir) cmds.push({name:'Upload', func:onUpload});
		if (!pathIsDir) cmds.push({name:'Download', func:onDownload});
		if (pathIsDir) cmds.push({name:'New File', func:onNewFile});
		if (pathIsDir) cmds.push({name:'New Folder', func:onNewFolder});
		cmds.push({name:'Delete', func:onDelete});

		/* as context menu * /
		let popupDiv;
		const openContextMenu = e => {
			e.preventDefault();		// no brower right-click
			e.stopPropagation();	// sometimes two files will get hit ...
			popupDiv.parentNode?.removeChild(popupDiv);

			// hmm how to handle this ...
			const closeEH = () => {
				window.removeEventListener('click', closeEH);
				window.removeEventListener('contextmenu', closeEH);
			};
			closeEH();

			popupDiv = Div({
				style : {
					zIndex : -1,
					position : 'absolute',
					left : e.pageX + 'px',
					top : e.pageY + 'px',
					backgroundColor : '#000000',
					border : '1px solid #5f5f5f',
					borderRadius : '7px',
					padding : '1px 3px 1px 3px',
					cursor : 'pointer',
				},
				appendTo : document.body,
				children : cmds.map(cmd =>
					Div({
						innerText : cmd.name,
						style : {
							backgroundColor : '#000000',
							border : '1px solid #5f5f5f',
							borderRadius : '7px',
							padding : '1px 3px 1px 3px',
						},
						events : {
							click : e => {
								e.stopPropagation();
								closeEH();
								cmd.func();
							},
						},
					})
				),
			});

			window.addEventListener('click', closeEH);
		};
		titleDiv.addEventListener('contextmenu', e => {
			e.preventDefault();
			openContextMenu(e);
		});
		/* */
		/* as buttons ... easier than handling page-wise mouse events ... but takes up more UI space ... */
		const imgsForCmds = {
			['Upload'] : 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAABhGlDQ1BJQ0MgcHJvZmlsZQAAKJF9kT1Iw0AcxV9TpVIqDhYUEcxQnSz4hThqFYpQIdQKrTqYXPoFTRqSFhdHwbXg4Mdi1cHFWVcHV0EQ/ABxdnBSdJES/5cUWsR4cNyPd/ced+8AoV5imtUxBmh6xUzGY2I6syoGXhFAH4IYwrjMLGNOkhLwHF/38PH1LsqzvM/9ObrVrMUAn0g8ywyzQrxBPL1ZMTjvE4dZQVaJz4lHTbog8SPXFZffOOcdFnhm2Ewl54nDxGK+jZU2ZgVTI54ijqiaTvlC2mWV8xZnrVRlzXvyF4ay+soy12kOIo5FLEGCCAVVFFFCBVFadVIsJGk/5uEfcPwSuRRyFcHIsYAyNMiOH/wPfndr5SYn3KRQDOh8se2PYSCwCzRqtv19bNuNE8D/DFzpLX+5Dsx8kl5raZEjoGcbuLhuacoecLkD9D8Zsik7kp+mkMsB72f0TRmg9xYIrrm9Nfdx+gCkqKvEDXBwCIzkKXvd491d7b39e6bZ3w+f+3K5+WF7fQAAAAZiS0dEAP8A/wD/oL2nkwAAAAlwSFlzAAAuIwAALiMBeKU/dgAAAAd0SU1FB+gHFwokALVS5AkAAAAZdEVYdENvbW1lbnQAQ3JlYXRlZCB3aXRoIEdJTVBXgQ4XAAABdklEQVRYw+2Wz0rDQBDGv+1JRRFfQHwfQdDYHPzXehYvgo+hb+VJvKkXPXhR20boUZAmn5cpLtNJG7ebFrELA8nOZr7fzu5OFghsBJsEM7EUs2wETwjmBCmWE2zNSrylxIdW1A4xRtyHaNcl3hYBTrCC4GkdM68iHj8TJWm3liGPvieM3U6CX3IEdUYS8cWBILhviA+GZ14BFNKXyhidmWYIwJshfuD5RwCk/9AA74QAZGoWR8pvAojvWEFkIQAJwQ/JRGL4SwG8Ut2RieyW6bgpNij9VwfXCInTwJzbnwbgv8/AAiAuAMEdKRxdgnsVvu15z90KdWNb4vfMOyTBV6+yvVcImEql7FuV0hj/4sXvjVRCKafux+FczFSXxV9swnkB0AL4VGu2EXH9V9Wft28B3KnvrgmuRxBfA3Cluh+tgWdjrtjTmBXzwgJYInj/i7t/qD0RXClL1ybBhxrFnwluTVqzZYLnBG+Me36IDQjeEry0Zv4Nnn4rczHjuc4AAAAASUVORK5CYII=',
			['Download'] : 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAABhGlDQ1BJQ0MgcHJvZmlsZQAAKJF9kT1Iw0AcxV9TpVIqDhYUEcxQnSz4hThqFYpQIdQKrTqYXPoFTRqSFhdHwbXg4Mdi1cHFWVcHV0EQ/ABxdnBSdJES/5cUWsR4cNyPd/ced+8AoV5imtUxBmh6xUzGY2I6syoGXhFAH4IYwrjMLGNOkhLwHF/38PH1LsqzvM/9ObrVrMUAn0g8ywyzQrxBPL1ZMTjvE4dZQVaJz4lHTbog8SPXFZffOOcdFnhm2Ewl54nDxGK+jZU2ZgVTI54ijqiaTvlC2mWV8xZnrVRlzXvyF4ay+soy12kOIo5FLEGCCAVVFFFCBVFadVIsJGk/5uEfcPwSuRRyFcHIsYAyNMiOH/wPfndr5SYn3KRQDOh8se2PYSCwCzRqtv19bNuNE8D/DFzpLX+5Dsx8kl5raZEjoGcbuLhuacoecLkD9D8Zsik7kp+mkMsB72f0TRmg9xYIrrm9Nfdx+gCkqKvEDXBwCIzkKXvd491d7b39e6bZ3w+f+3K5+WF7fQAAAAZiS0dEAP8A/wD/oL2nkwAAAAlwSFlzAAAuIwAALiMBeKU/dgAAAAd0SU1FB+gHFwojIi9zMyoAAAAZdEVYdENvbW1lbnQAQ3JlYXRlZCB3aXRoIEdJTVBXgQ4XAAABd0lEQVRYw+2XsU4CQRCGP8CChMTEIL6BFZFC6Qwd5T0Jb2DlY1BQm0hLbEgIJTZgoq3wAEYDrQ38Fi5hPEDYu4PqJpnk7vZ2/m9mLzt7ENWkGtKH8xpHN6mPJOf9qGGyMRBOt1wfDSARSwFSgBQgBUgBsjsaTgWpi/SAVPJoVCU3p4tUidPxBqbjvSFdmLGhGRuGxF/N2CCpJbgCen8gNmUOPcBmrTgVuEaammxWlQhXYD1zIc2QbuIePKpbIMbmfrxFvJrU6WcTxH+eoLg/hKe4VEZqId0h5WJC7BaXck6rhVQGaWICNGJUYr/MpYaZMyEUpBlxOfYvu9S0mtG24kxmCNSBAfAM1N0zbzsBFmZDyntAvAC3ETStxgKkkSnJJ1LhgD8zBaex1BtlgY555RxoHwTiN+aj01haJ4NUBN6BMzPwBTwB3wnJ54EgJD4DLpd0AdLcY6eL63OkIFyiwHO7jerTdfEVRBHp3n2Y84QzHrnYRSv5AyPcp+z8NxXpAAAAAElFTkSuQmCC',
			['New File'] : 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAIT3pUWHRSYXcgcHJvZmlsZSB0eXBlIGV4aWYAAHjarVhZsusoDP3XKnoJZhQsh7Gqd9DL7yPATpyb5Dp5L64YzCjpSEKI2n//dvoHP+M5kHUcfPR+w89GG3VCJWzzl8dbbXa8x0+vLnyf2uno0GgyKM38jHtHQzvqan3HtYnax+8L7RWVUHO3jpRWez6357WgDo8LLQqMmjtvdU1YCxm9KLLzuyyKfAx8Yq2WtbNdTeH2t4a1d16xxdvqjdlH1IPeLEOeVQjtRcexkJsCPRr2732oBk26GWU2vI0Jk0ojf2sSSsZbmQhhozD4cCaMDjOhAZQgAZTGtVHaDmHey+Ymoxe/K2xt2KQ3GXyH2lE+6M1RUy/alxocqAW/OswZ1s0f5dN25faF9g5z7KPvdw7l2PnUXspW7kVB93D3XkMfTIOLZD1k4RdTOyujhnFZpDhmeTy8eYLWBlTkiXjClrYCnarYL+MpKioN7LuyqqqkumqjLKqARKubZpRaF9JmNAaAFHUxogxWHtU1m2gqlEKbMnTIGn3Qosa2cWxXVNgqbVVhqFZYTGHK1w9dHdi7yFapLRyyAl1arBNUbArwS4FhQET1JVQ3BLw/jz/B1QBBN8QcwGDaMs0lslM35TIDaIOBDuW0esV1LQARYWsHYpQBAptXxikPilhrVgqCDAAogXRYo85AQDmnK4jU1hgPcGAd2BtzWI2h2unZDK9qLMFYPSw4AKEEsKx10B+2ATqUnHHWOecdu+CiS954sTzv2Yt7TmzYsmPPDJ/NkVMwwQYXfOAQQgwp6mjgvl2EncYQY0wJmyasnDA7YUBKWWeTbXbZZ84hR8qpQH2KLa74wiWUWFLV1VQYePWVa6ixpqYaVKnZ5ppv3EKLLXWoWjfddtd9Z+qhx54O1BasP54PUFMLNT2QkoF8oIZW5n0JJe7ECWZATFsFwBmoATEotmC2BWWtFuQEM5xHsAqnQaQTcKoSxICgbUq7rg7sFnKk09/BjTgM3PSfIkcC3UXkfuL2DLUqp0QZiE0zFKFuBtaH/haSDkmO1x9lB4l4R8IaLuTeYu3NdJkHJ4nCJXm3WOAybZV6TbEbW5Xr4EZZ7qk4abdN3gTDh2PoLY/GaiL0IWapZ2eaj0nnBqnq8Lih6dWPcZB4B0WG5QPyK9UgxIForJN1Ffdqci8sPhy7V567o9AeVFbbY/I7a6ZT9fBZiVk4EiHBswtXgyewJlw950k4UjJmMkRoGvxgEeHoBz+Q1omjg6fBEQ5bYQkM0QWOBj+AyA8ad54mYqaViSE9B/V5uchMPXApbFRPDaqUoY+uU6qdM0fdCjdWMXtfIRRVYmusu679NkCBaFCPCCs0qTuRHCdYhneVuqsNipnAN9vcOnfjcN56o6He3LOFACEf19ypf6nhwM0OPYIRiOAiyO1FGZGJcwbSxZRms5yIaqA19h+YZbRaGMc2MNMQbYKwIds2McMS2ZshhjyQm5hBM2BX3AbUOGR7dVa2Htoe9TAGWCgNvKY2ytJt6nfpBVRtoDJBibD/0GHtJm6LMxF7jDBkgYN2PEDCYtx2CBaiT67U1mrrvmVfExjtObbinYmZu4ew8F1qqaOf1oApAJEE4pI2UbFOgt335dJA64gbfBmoW2CifVUMb+Cz5NIjqGOgAPPE92A+s+hz24Q9US/bCVHK+ApvSuH5YB6VHMRqAPewR2tgPEH8UXOjoeYquAW3lE3DV27jwwp4wGNarQOIrsbQq4VzrZjWavVUod4FSmNqgAIa31vpsC0EWTkmDDj6p0YII23rVWKzkwHRD4u6QVsq7gNhu9lo1aVXLk9tkV4ap8zfK00PxYssmFfxxk3n2QJf4sUICAZ64CUWGWGC3nSnxQK92CtOG0CmuZauxQJr7tngRKgF54nf+0kG6HDb3yA4zVm0EUA7GCkaaxLDzgGeAUCLLmqGz4Iu3npxrk2UmlfNhF/BeYkNfQjOS0zoIii/YkIHKI+QxOncByRAZHrHAqr1U8OjYXnTi2AgluaW268mulvobSb9MvVySQOidcxCiYLYIty4m268i5v2002rbvzuxs1y47d+uvN2AVJBvHXghlHQzP7KK5h1OGEg7jsE2V2e+s6h0M2jPHEoh3oO3oenwzGxfB10bBz1OCKBK0mQkIP+cQRf0MGTCtJbHfzApdDfcCHiQejk8lVBJCIhJuBPgQ9vP3w9tPze2z84e3qJ5ydwYiZdnvruKAHsNHHHQSzID9xxar06Sh7LO/WgUav3sokgZKjIVJAZGr/QkBus9NFR8UYj6IJDe64RD/pAjw7MPdEHMYNHjXg8/+mJSnylEfT91HNJV6ON33wDvXcO130DfRs0PGoCfTT1TUl/6oce/dH3DL4MtL70lvSJWel7HZGKb6qKseAcxxXC4pKNk1Ya6vSDM77fb0MV+uB/PWrp5YBD1fYKKyV2lsf1nXE1xBB8x2l3BJv0dXfFHrfD7cOjdnFJwi9O9ZfxXuyxvAv59oiP/jTk2yM+OoV889Kaq3l2u+4zxfDkhi3nOX11w96zBiNpILkIhMdhpDy/yYackyH0fTbknAyhT7Mhx93fSGiPi2bOgBphDca3zEAGV+qsmhWo5aYZGFBHuLt817+dgns1L8MTZsKpUpmBM3gFjnCM8LCV/cQZ1tHqJjiLRfm7/u0hrKcrJr+gipK0ur+92z1p5UynW6ZA3PqzXAHkNLMFe65gpgpGokDihGkpdOQKznutPIEgJI5Cj5194Z9pgpUkoFuWQHaWUMIJQqfsh6x6n/jYnqQ96Ere40rag67kPa6kPehF3uPEk0jqxtVE6REk+hyl5wEp7d4OEov0PxRiyTv5DMSgAAABhGlDQ1BJQ0MgcHJvZmlsZQAAeJx9kT1Iw1AUhU9TpSIVh3YQcchQnSxIleKoVShChVArtOpg8tI/aGJIUlwcBdeCgz+LVQcXZ10dXAVB8AfE2cFJ0UVKvC8ptIjxweV9nPfO4b77AKFZY5rVMwFoum1m0ykxX1gRQ68IIUKVREJmljErSRn4rq97BPh+F+dZ/vf+XANq0WJAQCSeYYZpE68TJzdtg/M+cZRVZJX4nHjcpAaJH7muePzGueyywDOjZi47RxwlFstdrHQxq5ga8RRxTNV0yhfyHquctzhrtTpr98lfGC7qy0tcpxpBGgtYhAQRCuqoogYbcdp1Uixk6Tzl4x92/RK5FHJVwcgxjw1okF0/+B/8nq1Vmkx4SeEU0PviOB+jQGgXaDUc5/vYcVonQPAZuNI7/o0mMP1JeqOjxY6AwW3g4rqjKXvA5Q4w9GTIpuxKQSqhVALez+ibCkDkFuhf9ebWPsfpA5CjWWVugINDYKxM2Ws+7+7rntu/d9rz+wHKUnLKZ1KQWgAADXhpVFh0WE1MOmNvbS5hZG9iZS54bXAAAAAAADw/eHBhY2tldCBiZWdpbj0i77u/IiBpZD0iVzVNME1wQ2VoaUh6cmVTek5UY3prYzlkIj8+Cjx4OnhtcG1ldGEgeG1sbnM6eD0iYWRvYmU6bnM6bWV0YS8iIHg6eG1wdGs9IlhNUCBDb3JlIDQuNC4wLUV4aXYyIj4KIDxyZGY6UkRGIHhtbG5zOnJkZj0iaHR0cDovL3d3dy53My5vcmcvMTk5OS8wMi8yMi1yZGYtc3ludGF4LW5zIyI+CiAgPHJkZjpEZXNjcmlwdGlvbiByZGY6YWJvdXQ9IiIKICAgIHhtbG5zOnhtcE1NPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvbW0vIgogICAgeG1sbnM6c3RFdnQ9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC9zVHlwZS9SZXNvdXJjZUV2ZW50IyIKICAgIHhtbG5zOmRjPSJodHRwOi8vcHVybC5vcmcvZGMvZWxlbWVudHMvMS4xLyIKICAgIHhtbG5zOkdJTVA9Imh0dHA6Ly93d3cuZ2ltcC5vcmcveG1wLyIKICAgIHhtbG5zOnRpZmY9Imh0dHA6Ly9ucy5hZG9iZS5jb20vdGlmZi8xLjAvIgogICAgeG1sbnM6eG1wPSJodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvIgogICB4bXBNTTpEb2N1bWVudElEPSJnaW1wOmRvY2lkOmdpbXA6NzU4NjMwMGYtNjRmYS00MDMyLTlkYWMtN2IxMTdkOGQyYjgyIgogICB4bXBNTTpJbnN0YW5jZUlEPSJ4bXAuaWlkOjAwYTExNjRmLWFiNDgtNGVhMy04NzFhLWU2YmQ2ZWNjNGRkYyIKICAgeG1wTU06T3JpZ2luYWxEb2N1bWVudElEPSJ4bXAuZGlkOjI4ZmViYjVjLTRlMWEtNDAzMC1hODIwLTZjZTg0Y2U2MTA2NyIKICAgZGM6Rm9ybWF0PSJpbWFnZS9wbmciCiAgIEdJTVA6QVBJPSIyLjAiCiAgIEdJTVA6UGxhdGZvcm09IkxpbnV4IgogICBHSU1QOlRpbWVTdGFtcD0iMTcyMTM3NTg4NTExNDc2OCIKICAgR0lNUDpWZXJzaW9uPSIyLjEwLjM4IgogICB0aWZmOk9yaWVudGF0aW9uPSIxIgogICB4bXA6Q3JlYXRvclRvb2w9IkdJTVAgMi4xMCIKICAgeG1wOk1ldGFkYXRhRGF0ZT0iMjAyNDowNzoxOVQxMzo1ODowMyswNjowMCIKICAgeG1wOk1vZGlmeURhdGU9IjIwMjQ6MDc6MTlUMTM6NTg6MDMrMDY6MDAiPgogICA8eG1wTU06SGlzdG9yeT4KICAgIDxyZGY6U2VxPgogICAgIDxyZGY6bGkKICAgICAgc3RFdnQ6YWN0aW9uPSJzYXZlZCIKICAgICAgc3RFdnQ6Y2hhbmdlZD0iLyIKICAgICAgc3RFdnQ6aW5zdGFuY2VJRD0ieG1wLmlpZDo3ZDA3YjY4My1mMjMwLTQ1MjUtOWU5Ni0zZDhhZDc4ZjRjYTQiCiAgICAgIHN0RXZ0OnNvZnR3YXJlQWdlbnQ9IkdpbXAgMi4xMCAoTGludXgpIgogICAgICBzdEV2dDp3aGVuPSIyMDI0LTA3LTE5VDEzOjU4OjA1KzA2OjAwIi8+CiAgICA8L3JkZjpTZXE+CiAgIDwveG1wTU06SGlzdG9yeT4KICA8L3JkZjpEZXNjcmlwdGlvbj4KIDwvcmRmOlJERj4KPC94OnhtcG1ldGE+CiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAKICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIAogICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAKICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIAogICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAKICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIAogICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAKICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIAogICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAKICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIAogICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAKICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIAogICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAKICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIAogICAgICAgICAgICAgICAgICAgICAgICAgICAKPD94cGFja2V0IGVuZD0idyI/Pihzw7IAAAAGYktHRAD/AP8A/6C9p5MAAAAJcEhZcwAALiMAAC4jAXilP3YAAAAHdElNRQfoBxMHOgWWwytdAAAAGXRFWHRDb21tZW50AENyZWF0ZWQgd2l0aCBHSU1QV4EOFwAAAQlJREFUWMPtlz0OgkAQhR/EwphszUk8B0fwAtzAeAYL76OFVlhoYaW3oKHA5FmwBEGQZXf5S5gpaJjZb+btQAYYrRE+iBOIBFT2F4gdiJXp4fsWh1b5HYRnUjlBxCACEEIxzilBPPQg0rYTRKAR+324JkSuuTAA8PQhshR68uWx2hBmAJGMXldA3NSmwwzg0DAd264BlhIiqgF4dgugMqIlc3v5qjr1BbmGlYUgQtv/AHUJLLzbjwR/bGIAqeb8aWdx1MJJdWC+hIMDLAzjr8PeAQt55zswSoC31ExY1F8UcjcAXORzY7HQLNe5u8WkrvI0Ryxz+n2tZlW+11nRji2X07InMoePsdoHHAdgdUB5RO8AAAAASUVORK5CYII=',
			['New Folder'] : 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAABhGlDQ1BJQ0MgcHJvZmlsZQAAKJF9kT1Iw0AcxV9bpUUqDi0i4pCh6mJBVMRRq1CECqFWaNXB5NIvaNKQpLg4Cq4FBz8Wqw4uzro6uAqC4AeIs4OToouU+L+k0CLGg+N+vLv3uHsH+BsVpppd44CqWUY6mRCyuVUh+IogIgihH6MSM/U5UUzBc3zdw8fXuzjP8j735+hV8iYDfALxLNMNi3iDeHrT0jnvE0dZSVKIz4nHDLog8SPXZZffOBcd9vPMqJFJzxNHiYViB8sdzEqGSjxFHFNUjfL9WZcVzluc1UqNte7JXxjOayvLXKc5hCQWsQQRAmTUUEYFFuK0aqSYSNN+wsM/6PhFcsnkKoORYwFVqJAcP/gf/O7WLExOuEnhBND9Ytsfw0BwF2jWbfv72LabJ0DgGbjS2v5qA5j5JL3e1mJHQN82cHHd1uQ94HIHGHjSJUNypABNf6EAvJ/RN+WAyC3Qs+b21trH6QOQoa5SN8DBITBSpOx1j3eHOnv790yrvx9hlHKgn1zBvAAAAAZiS0dEAP8A/wD/oL2nkwAAAAlwSFlzAAAuIwAALiMBeKU/dgAAAAd0SU1FB+gHEwgXENBo0mQAAAAZdEVYdENvbW1lbnQAQ3JlYXRlZCB3aXRoIEdJTVBXgQ4XAAAA1klEQVRYw+2WPQrCQBCFH9EiQTxO+tzEU3gFY59brb3XENKHz2YCKiHkZ7MbZB8MW8ww8+aXlRIS9gZQDmpALYgfeYFqULYlgWYg8FppzW8+hUCfeTmgq0DdCiLNFAKAGNHXZvMEFROrWvaV8EGgsOCA6hmtHfU7y9Ay6kyq4ATM7rZkDnwSOIDutprhCcxc7VNUAmN+s9iX9xgw1sPvvnpC9BZsSgDkQM7LtPqc/P9ugZX9K/OPS+h2V4FZH5ItZsDXl8wtJTB0Ca/2XiSdg1y/hISYeAMW5MAnrSYD2QAAAABJRU5ErkJggg==',
			Delete : 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAABhGlDQ1BJQ0MgcHJvZmlsZQAAKJF9kT1Iw1AUhU9TpSIVh3YQcchQnSxIleKoVShChVArtOpg8tI/aGJIUlwcBdeCgz+LVQcXZ10dXAVB8AfE2cFJ0UVKvC8ptIjxweV9nPfO4b77AKFZY5rVMwFoum1m0ykxX1gRQ68IIUKVREJmljErSRn4rq97BPh+F+dZ/vf+XANq0WJAQCSeYYZpE68TJzdtg/M+cZRVZJX4nHjcpAaJH7muePzGueyywDOjZi47RxwlFstdrHQxq5ga8RRxTNV0yhfyHquctzhrtTpr98lfGC7qy0tcpxpBGgtYhAQRCuqoogYbcdp1Uixk6Tzl4x92/RK5FHJVwcgxjw1okF0/+B/8nq1Vmkx4SeEU0PviOB+jQGgXaDUc5/vYcVonQPAZuNI7/o0mMP1JeqOjxY6AwW3g4rqjKXvA5Q4w9GTIpuxKQSqhVALez+ibCkDkFuhf9ebWPsfpA5CjWWVugINDYKxM2Ws+7+7rntu/d9rz+wHKUnLK2aV6FwAAAAZiS0dEAP8A/wD/oL2nkwAAAAlwSFlzAAAuIwAALiMBeKU/dgAAAAd0SU1FB+gHEwgBHitISrQAAAAZdEVYdENvbW1lbnQAQ3JlYXRlZCB3aXRoIEdJTVBXgQ4XAAACIElEQVRYw+2WTWsTURSGnzszZmgSdzKSgm5cKGjVCmlFaBCl7vQfdGndSVuwXWkqAdeWqosu6kcFoSCCrkRQzELwKxSTSiP4C0pdFdNMnFwX02DmZqKTZsYvemAW99wz8z5c3nPuCALE12OZx8BZOosn8UL+3K+KhCIkgINKTT9wj63FCEIseTJSLscLedlYGsoLT4FhwosFpFRzz4AzjYWmbJ4m+jjVvND4w/HXAXz+DZoeDdWEw5uPHpG4s2lC/zZsasd9qllCiOfxQr7lhI02xQ+AdMgAb4GBoCbsieD4e/6JLtgGaHtlxeZnMR/dR2QG2pbJwaNs3LlBdeYaCBEegDh5Av3IYbS9ezBzWURm0Fe8MjWBk0rx7cB+5E9AOwaQL17hfCi6MMkkZu6KB6IhLhMJt7dXyoiXr8P1gH1hHKdYaoFoES9/wpyaDuyBdpOwCBxq2YjtIDZ3Hb3P3ZLr63xZW/OKT2Zhw/b7bCleyPd11wV2DXt0zHMSAcVDbEO7Ru32AjjOj1y9TmzxYcfiWwIQQ2nMq5dBb7owNY3KxEXk8f5oAcRQGjM3jdiZdO/W0jLGStn1QyJBZXK8YwitG3F7dAzzUrYriGAAvZY7gBRxqjbYNV8Ieq0QJ2HKQiR9xJuMqUJIa1cgACPQJHxfojp7C7HbwpmZ84orEPr5EcTqKmLpY3gAAPW7i4Fa1Lg5v/0/8H8AvItA641f8jtDCMZ/I7Ih8wAAAABJRU5ErkJggg==',
		};
		[...cmds].reverse().forEach(cmd => {
			A({
				href : '#',
				title : cmd.name,
				style : {
					color : '#ff3f3f',
					cssFloat : 'right',
					//textAlign : 'right',	// for children?
					right : '0px',
					backgroundColor : '#000000',
					border : '1px solid #5f5f5f',
					borderRadius : '7px',
					paddingLeft : '3px',
					paddingRight : '3px',
				},
				events : {
					click : e => {
						e.stopPropagation();	//stop fallthru to title click
						cmd.func();
					},
				},
				appendTo : titleDiv,
				children : [
					Img({
						src : imgsForCmds[cmd.name],
						height : 14,
					}),
				],
			});
		});
		/**/
	};

	FS.chdir('/');
	makeFileDiv('/', '/', undefined);
	FS.chdir('/');

	taDiv = Div({
		id : 'taDiv',
		style : {
			position : 'absolute',
			display : 'none',
			//overflow : 'hidden',
			zIndex : -1,
		},
		events : {
			keydown : async (e) => {
				//what's a good hotkey for run?
				// ctrl-r ? nah that's "reload"
				// shift-f5? can browser trap f-keys?
				// shift-enter?
				if (e.shiftKey && e.key == 'Enter') {
					e.preventDefault();
					editorRun();
				}
			},
		},
		appendTo : document.body,
	});

	titleBarDiv = Div({
		style : {
			height : '1em',
			position : 'absolute',
			display : 'none',
			border : '1px solid #5f5f5f',
			borderRadius : '7px',
			padding : '1px',
			backgroundColor : '#000000',
		},
		appendTo : document.body,
		children : [
			//run
			A({
				href : '#',
				title : 'Shift+Enter to Run',
				style : {
					border : '1px solid #5f5f5f',
					borderRadius : '7px',
					padding : '3px',
				},
				events : {
					click : async (e) => {
						editorRun();
					},
				},
				children : [
					Img({
						src : 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAABhGlDQ1BJQ0MgcHJvZmlsZQAAKJF9kT1Iw0AcxV/TSkUqDu0g4pChOlkRFXHUKhShQqgVWnUwufQLmhiSFBdHwbXg4Mdi1cHFWVcHV0EQ/ABxdnBSdJES/5cUWsR4cNyPd/ced+8AoVFlmhUaAzTdNjOppJjLr4jhV4QRRQijiMjMMmYlKQ3f8XWPAF/vEjzL/9yfo1ctWAwIiMQzzDBt4nXiqU3b4LxPHGNlWSU+Jx4x6YLEj1xXPH7jXHJZ4JkxM5uZI44Ri6UOVjqYlU2NeJI4rmo65Qs5j1XOW5y1ao217slfGCnoy0tcpzmIFBawCAkiFNRQQRU2ErTqpFjI0H7Sxz/g+iVyKeSqgJFjHhvQILt+8D/43a1VnBj3kiJJoOvFcT6GgPAu0Kw7zvex4zRPgOAzcKW3/RsNYPqT9Hpbix8BfdvAxXVbU/aAyx2g/8mQTdmVgjSFYhF4P6NvygPRW6Bn1euttY/TByBLXaVvgINDYLhE2Ws+7+7u7O3fM63+fgBQSXKZtanoYgAAAAZiS0dEAP8A/wD/oL2nkwAAAAlwSFlzAAAuIwAALiMBeKU/dgAAAAd0SU1FB+gHEwQwFATaXXwAAAAZdEVYdENvbW1lbnQAQ3JlYXRlZCB3aXRoIEdJTVBXgQ4XAAACRklEQVRYw8WXzWsTURTFfzMdMBWLXai4cOUi0hakdVLIUtpVCvkHFNx0PSAoFsUKGhAEC8ZZu3GRjd0VGgQV3Qk6tAgGHKEgfmEiWKmYFmqfmxt5bVN985HxbGfenPPOvHfvuRaG8ALrIDAFTABjQB4YkMdrwFtgCXgM1H1XrZp81zIgzgMzwBkgZ6h3HagBt3xXhbEEeIHVD1SA80Af8bAJVIFrvqt+GgvwAus4sAAMkw4aQNl31co/BXiBVQAWgcOkixZQ8l0V7ClAdv68B+S6iKLuhKWR7wdepGj7335HwXdVG8DWHtzIgBzhqGxzQK5aI8Fpj4pfwLDvqrDjwIwp+dWh91wf+cLJA1eSCOgTTiwvsAaBz6ZF5u6pLQAUiqD5jAefLtDeWoojYh04agOlCBVOuz4WhSOnuTz0MK4bOWDKBiaTeDm47xDT+Qrnjj2h3x6LunzSBkaTnqgEboza0tVSQQw38rbWUlNBx42LJxZMXh+w+c+wJUykBoXiZfMpt9+UTV5fc4AQcNMgX934yvy7O7z6cdN0SegAy0kFJChKy45kuOkMd63jkQPUpSzmMtq1XorrtqTXmumqZvsj3zZa3Atnuf9hIi45QM131Xe9Hb8GnIxu3yYw8qcdS3SuZnj9q524rheiWQklvUZDuNgmQDJaWYJjr9CSeN7eJUBErEg+aPWIvLRzNtjVCyS3F+VQpml7cedM0FWA5sQ4MCcBMslpnwPGu01FUYbTS8DZTIfTPcbzkkS4buN5KH0l0nj+GwVB22gu8TRJAAAAAElFTkSuQmCC',
						height : 14,
					}),
				],
			}),

			//save
			editorSaveButton = A({
				href : '#',
				style : {
					border : '1px solid #5f5f5f',
					borderRadius : '7px',
					padding : '3px',
				},
				attrs : {
					disabled : 'disabled',		// bleh, only works with buttons ... why is js behavior so unevenly applied?
				},
				events : {
					click : e => { editorSave(); },
				},
				children : [
					Img({
						src : 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAABhGlDQ1BJQ0MgcHJvZmlsZQAAKJF9kT1Iw0AcxV/TSkUqDu0g4pChOlkRFXHUKhShQqgVWnUwufQLmhiSFBdHwbXg4Mdi1cHFWVcHV0EQ/ABxdnBSdJES/5cUWsR4cNyPd/ced+8AoVFlmhUaAzTdNjOppJjLr4jhV4QRRQijiMjMMmYlKQ3f8XWPAF/vEjzL/9yfo1ctWAwIiMQzzDBt4nXiqU3b4LxPHGNlWSU+Jx4x6YLEj1xXPH7jXHJZ4JkxM5uZI44Ri6UOVjqYlU2NeJI4rmo65Qs5j1XOW5y1ao217slfGCnoy0tcpzmIFBawCAkiFNRQQRU2ErTqpFjI0H7Sxz/g+iVyKeSqgJFjHhvQILt+8D/43a1VnBj3kiJJoOvFcT6GgPAu0Kw7zvex4zRPgOAzcKW3/RsNYPqT9Hpbix8BfdvAxXVbU/aAyx2g/8mQTdmVgjSFYhF4P6NvygPRW6Bn1euttY/TByBLXaVvgINDYLhE2Ws+7+7u7O3fM63+fgBQSXKZtanoYgAAAAZiS0dEAP8A/wD/oL2nkwAAAAlwSFlzAAAuIwAALiMBeKU/dgAAAAd0SU1FB+gHEwQxBXdxTM8AAAAZdEVYdENvbW1lbnQAQ3JlYXRlZCB3aXRoIEdJTVBXgQ4XAAAB5UlEQVRYw+2XPU9UQRiFn3ddE9aG0KF0WBHDR03cBBMLQ0VDgYmdriUVDQUk/gBMSCz0DxD+AIWJ8WOBihCjhZ0fBUpJISwhsIfmHXO9XHZW7u6NxZ5mPt6ZOWfOfWduBgBJVUl1SU11D28lVUjDyU9UDC6IMEl14C7QAF4CB4n4LHAH+Am84nI8BW4Cv3yNdN83YNL73wHTZtYIDgTbn2e4s+6xnRbkSNpJj0v2Sar47i84UQLM5xzQJfhup333AFPAhqRKiYJwmYjCBKREbAcR5Q6t/Qi4ARy1I0LS65CUMQFNL69FFv3SInzWam5MwA8vJyTNA5ttOjIBjHl9l8gRCljOiA1LOsxx8RxLGs1YdzkMKEWs/Qo8AL5fIS/2gRkz+5znE2BmdUnDwHgsF1K588nMzmIDy20eHwEfu3E0y5H8GASGcnLsm9nePwmQ1AesAk86sUtJa8BjMztq14GVTpE75rx8GBUgqT9Bvg0sAr+vSFwBngH3gDlJC+nPkeXA7UT/CzN7n9P+JaDuzUHgLwFZ94Al6qcdsL/RKljo37AnoCegJ+C/FSCvDxTIG7hUBrb8aVaTFO7vP08zSSM5yW4l6jVJDaDm7U2TVAXeANcLdv8EuJ98IX/o8vM8oOlcVYBzQKxhLYk+dM8AAAAASUVORK5CYII=',
						height : 14,
					}),
				],
			}),

			// reload
			A({
				href : '#',
				style : {
					border : '1px solid #5f5f5f',
					borderRadius : '7px',
					padding : '3px',
				},
				events : {
					click : e => { editorLoad(); },
				},
				children : [
					Img({
						src : 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAABhGlDQ1BJQ0MgcHJvZmlsZQAAKJF9kT1Iw0AcxV/TSkUqDu0g4pChOlkRFXHUKhShQqgVWnUwufQLmhiSFBdHwbXg4Mdi1cHFWVcHV0EQ/ABxdnBSdJES/5cUWsR4cNyPd/ced+8AoVFlmhUaAzTdNjOppJjLr4jhV4QRRQijiMjMMmYlKQ3f8XWPAF/vEjzL/9yfo1ctWAwIiMQzzDBt4nXiqU3b4LxPHGNlWSU+Jx4x6YLEj1xXPH7jXHJZ4JkxM5uZI44Ri6UOVjqYlU2NeJI4rmo65Qs5j1XOW5y1ao217slfGCnoy0tcpzmIFBawCAkiFNRQQRU2ErTqpFjI0H7Sxz/g+iVyKeSqgJFjHhvQILt+8D/43a1VnBj3kiJJoOvFcT6GgPAu0Kw7zvex4zRPgOAzcKW3/RsNYPqT9Hpbix8BfdvAxXVbU/aAyx2g/8mQTdmVgjSFYhF4P6NvygPRW6Bn1euttY/TByBLXaVvgINDYLhE2Ws+7+7u7O3fM63+fgBQSXKZtanoYgAAAAZiS0dEAP8A/wD/oL2nkwAAAAlwSFlzAAAuIwAALiMBeKU/dgAAAAd0SU1FB+gHEwQyJWcyP8QAAAAZdEVYdENvbW1lbnQAQ3JlYXRlZCB3aXRoIEdJTVBXgQ4XAAAB+UlEQVRYw8WXT0hUURTGv2tiOA0ECmXhIoKQBEEEcdHCTeBOaCmtAikH3LUUWwRCIG1duHHhwl2LRKQQXAgRWePGRX8wEHUmhFaDimL82lxDXvdeZ95943yrx3vnfN85755z7r1SBIA+NRLAZ2AGaG1kAACbQHcjAwA4BJ5dprgBvvA/3gDX6yF4BRgG5oBvhLENPMhSfNSS1oI/wAvAxAh3AmvE4R3Qkka8B9iNFP+RalYAd4BypPg8cC2N+FVg4wLyX8ACsO/4VgFGYtZ9IiC8AzwGmhxzAGAduBsj3mYzcGENaAsMolepii1B+Nwj/h3IeyZhGRjKqt8/eAIY9NhPAR1Zibd6xD/Wc6Q3nXu+77FZrGcAzeeeb3psfkb81W5JBcenOWNMMRmA71BxGJHgPUnjjverkorJJSh5SGKK7JbnfclVA7se48GIAHy+e74123N0wQHQnmL9261vEiVfF0jSWwdXTtJ0iuynra+q0PgXdX9gHxirIfuxAM/ARc7LAefXQC7gm7M2PrxP+hgHSZekjUBb7kualbRii8lIui3poaSnkm54/I4k9RljvlbzC5+QPUZrreLJDMVfph2lBeA4QvgEGI/dJXsdJ59qUMz08movJUvAaUD01HbRo2p5TYpA8pL67UZzNiF/S9qS9MkYU6mF7y+NXuL7i6ZMtwAAAABJRU5ErkJggg==',
						height : 14,
					}),
				],
			}),

			//share / rewrite url
			A({
				href : '#',
				style : {
					border : '1px solid #5f5f5f',
					borderRadius : '7px',
					padding : '3px',
				},
				events : {
					click : e => {
						const newUrlParams = new URLSearchParams();
						newUrlParams.set('file', runfile);
						newUrlParams.set('dir', rundir);
						newUrlParams.set('args', runargs);
						const url = location.origin + location.pathname + '?' + newUrlParams.toString();
						history.replaceState({
							runfile : runfile,
							rundir : rundir,
							runargs : runargs,
						}, document.title, url);

						navigator.clipboard.writeText(url);

						navigator?.share({
							title : document.title,
							text : 'GLApp',
							url : url,
						})
					},
				},
				children : [
					Img({
						src : 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAABhGlDQ1BJQ0MgcHJvZmlsZQAAKJF9kT1Iw0AcxV/TSqVUHNpBxCFDdbIgWsRRq1CECqFWaNXB5NIvaNKSpLg4Cq4FBz8Wqw4uzro6uAqC4AeIs4OToouU+L+k0CLGg+N+vLv3uHsHCK0q08zABKDplpFJJcVcflUMviKICEJIICAzsz4nSWl4jq97+Ph6F+dZ3uf+HANqwWSATySeZXXDIt4gnt606pz3iaOsLKvE58TjBl2Q+JHristvnEsOCzwzamQz88RRYrHUw0oPs7KhESeIY6qmU76Qc1nlvMVZqzZY5578heGCvrLMdZojSGERS5AgQkEDFVRhIU6rToqJDO0nPfzDjl8il0KuChg5FlCDBtnxg//B727N4tSkmxROAn0vtv0xCgR3gXbTtr+Pbbt9AvifgSu966+1gJlP0ptdLXYEDG4DF9ddTdkDLneAoae6bMiO5KcpFIvA+xl9Ux6I3AKhNbe3zj5OH4AsdZW+AQ4OgbESZa97vLu/t7d/z3T6+wFaYXKdgHsyPwAAAAZiS0dEAP8A/wD/oL2nkwAAAAlwSFlzAAAuIwAALiMBeKU/dgAAAAd0SU1FB+gHEwo1B/eNxe0AAAAZdEVYdENvbW1lbnQAQ3JlYXRlZCB3aXRoIEdJTVBXgQ4XAAADAUlEQVRYw81XPUwUQRSeO3KJgViAhbHDaAXG4kqJnQ2NVEaiiVpamAsWGq0oDFEbLbAT7DQEzEFIKDhOExGN5AINajbcBvnZHLe3t7u3fzN7szvzbHbNcZ4Rwy74mknmTfb75u2b772HUAy2trbWqev6c9d1t33fB9d1TULIzPr6+gUUt4mieIZS+gMCM00TPM8DAADOObUs63qc+AnXdQsAABjjRVEUexBCKJfLnTAM4xFjDBhjtFKp9MaCXi6X+wEA6vV6cWFhoaPZb9v2YwAA27Zfx0LAsqynAACO4zxo5V9eXj4NAOB5XjHcS0ZJgDF2HCGEOOd6K//ExIQcnOuMJQKmad4JItAyxNVqtR8AgBDyJXLwjY2NboxxLkh+uru7e6XJf6perxcBAKrVaiYy4Hw+n9J1/aHneQQAgFJqAQAwxgBjPKvr+rDjOC9839eC2y9NTk6mIgEvlUoXCSHfQ0DTNF8GInTb930TGoxzDhjjN+VyueOvHx4aGkptbW2lVVXtW11d7W72C4LQZVnWOGMMglt9lSRpj8oVCoUuRVFuGIYxrGnaXUEQzu3rVoqi3KOUVpqYf5IkKR0k0i1KaRUAwPd9W9O0+2NjY9GE1DCMVyGo4zjfNE1bCslwzm1CyOeQmOM4s4IgdEeWTJqmDQRJZO/s7FwK97PZ7LFarTYaAlNKtxVFGYj8GWGM3wMA1Gq1m6384e1VVb0aJW6jEqY552hubi77h7NvEUKovb39fFwEjtYwxu+O4hc0JuHlMAklSfqVhNPT04eThMEzHD+yZ/hfCFFomUwmtbm5mVZVtW9lZeVAUmya5r9JcYTFyGouRoSQN7Isd0RKYp/leLSxHE9NTaUij0ZjQ8I5p6VS6XAakoO2ZJEqIee8J1gXW/lHRkY+IIRQIpE4GwuBZDJpBWvLrndwcPAkQgi1tbXpsQ8m+Xy+1WDyBADAsqx4BpOm0eyjKIq9CCE0Pz+/ZzSTZbk3LgL7GU6vxV5ZAzF61jCeG4SQmWKx+Nt4/hMEvsjczhecQwAAAABJRU5ErkJggg==',
						height : 14,
					}),
				],
			}),

			editorFileNameSpan = Span({
				style : {
					paddingLeft : '5px',
				},
			}),

			editorArgsInput = Input({
				value : runargs,
				placeholder : 'args in JSON format',
				style : {
					color : '#ffffff',
					background : 'Transparent',
					position : 'absolute',
					right : '0px',
				},
			}),
		],
	});

	outDiv = Div({
		style : {
			position : 'absolute',
			display : 'none',
			zIndex : -1,
		},
		appendTo : document.body,
		children : [
				// save to window for debugging
				window.stdoutTA = stdoutTA = TextArea({
				readOnly : true,
				style : {
					backgroundColor : '#000000',
					color : '#ffffff',
					width : '100%',
					height : '100%',
					tabSize : 4,
					MozTabSize : 4,
					OTabSize : 4,
					whiteSpace : 'pre',
					overflowWrap : 'normal',
					overflow : 'auto',
				},
			}),
			stdinTA = TextArea({
				style : {
					position : 'absolute',	// \_ these two together put it at the bottom of its container
					bottom : '0px',			// /
					backgroundColor : '#000000',
					color : '#ffffff',
					width : '100%',
					height : '1em',
					tabSize : 4,
					MozTabSize : 4,
					OTabSize : 4,
					whiteSpace : 'pre',
					overflowWrap : 'normal',
					overflow : 'hidden',
				},
				events : {
					keydown : e => {	// keypress doesn't work with TextArea + Arrow* keys
						// what should execute? enter or shift+enter ?
						if (e.code == 'Enter') {
							e.preventDefault();
							const txt = stdinTA.value;
							stdinTA.value = '';
							if (lua) {
								luaPrint('> '+txt);
								luaCmdHistory.push(txt);
								luaCmdHistoryIndex = luaCmdHistory.length;

								const [success, result] = lua.run(`
local l = ...
local f, err
xpcall(function()
	f, err = assert(load('return '..l))
end, function(err)
end)
if not f then
	f, err = load(l)
end
if not f then
	return false, err
end

local success, out
xpcall(function()
	local t = table.pack(f())
	for i=1,t.n do
		t[i] = tostring(t[i])
	end
	if t.n > 0 then
		out = table.concat(t, '\\t')
	end
	success = true
end, function(err)
	out = err..'\\n'..debug.traceback()
end)
return success, out
`, txt);
								if (success) {
									if (typeof(result) == 'string') {
										luaPrint(result);
									}
								} else {
									luaPrintErr(result);
								}
							} else {
								M.printErr('lua state not present');
							}
						} else if (e.code == 'ArrowUp') {
							if (luaCmdHistory.length) {
								luaCmdHistoryIndex--;
								if (luaCmdHistoryIndex < 0) luaCmdHistoryIndex = luaCmdHistory.length-1;
								stdinTA.value = luaCmdHistory[luaCmdHistoryIndex];
							}
							e.preventDefault();
						} else if (e.code == 'ArrowDown') {
							if (luaCmdHistory.length) {
								luaCmdHistoryIndex++;
								if (luaCmdHistoryIndex >= luaCmdHistory.length) luaCmdHistoryIndex = 0;
								stdinTA.value = luaCmdHistory[luaCmdHistoryIndex];
							}
							e.preventDefault();
						}
					},
				},
			}),
		],
	});

	// ace editor: https://github.com/ajaxorg/ace
	aceEditor = ace.edit("taDiv");
	aceEditor.setBehavioursEnabled(false);
	aceEditor.setTheme("ace/theme/tomorrow_night_bright");
	const LuaMode = ace.require("ace/mode/lua").Mode;
	aceEditor.session.setMode(new LuaMode());
}

document.body.style.overflow = 'hidden';	//slowly sorting this out ...
let canvas;
let canvasOutputSplit;

const rootSplit = new Split({
	bounds : [0, 0, window.innerWidth, window.innerHeight],
	dir : 'vert',
	offset : window.innerWidth / 4,
	onDrag : (split, childBounds) => {
		const L = childBounds.L;
//console.log('setting fsDiv to', L);
		fsDiv.style.left = L[0]+'px';
		fsDiv.style.top = L[1]+'px';
		fsDiv.style.width = L[2]+'px';
		fsDiv.style.height = L[3]+'px';
	},
	R : new Split({
		dir : 'vert',
		offset : window.innerWidth / 2,
		onDrag : (split, childBounds) => {
			const L = childBounds.L;
//console.log('setting taDiv to', L);
			titleBarDiv.style.left = L[0] + 'px';
			titleBarDiv.style.top = L[1] + 'px';
			titleBarDiv.style.width = (L[2] - 2) + 'px';	// minus 1px padding x2
			titleBarDiv.style.height = '20px';

			taDiv.style.left = L[0] + 'px';
			taDiv.style.top = (L[1] + 24) + 'px';
			taDiv.style.width = L[2] + 'px';
			taDiv.style.height = (L[3] - 24) + 'px';

			const R = childBounds.R;
		},
		R : canvasOutputSplit = new Split({
			dir : 'horz',
			offset : window.innerHeight / 2,
			onDrag : (split, childBounds) => {
				const U = childBounds.L;
				if (canvas) {
					let canvasWidth, canvasHeight;
					if (editmode) {
						canvas.style.left = U[0] + 'px';
						canvas.style.top = U[1] + 'px';
						canvasWidth = U[2];
						canvasHeight = U[3];
					} else {
						canvas.style.left = '0px';
						canvas.style.top = '0px';
						canvasWidth = window.innerWidth;
						canvasHeight = window.innerHeight;
					}
					canvas.width = canvasWidth;
					canvas.height = canvasHeight;
					canvas.style.width = canvasWidth+'px';
					canvas.style.height = canvasHeight+'px';

					if (luaJsScope && luaJsScope.sdlWindow) {
						// NOTICE: SDL shows that for fullscreen, this will call "SDL_UpdateFullscreenMode", which might be more baggage than I want.
						// Lucky for me I'm using windowed SDL and not fullscren SDL.
						// For windows all it does is set the window size and issue a SDL_WINDOWEVENT_SIZE_CHANGED
						//
						// I wonder why it flickers while it's resizing ...
						M._SDL_SetWindowSize(luaJsScope.sdlWindow, canvasWidth, canvasHeight);
					}

					const D = childBounds.R;
					outDiv.style.left = D[0] + 'px';
					outDiv.style.top = D[1] + 'px';
					outDiv.style.width = D[2] + 'px';
					outDiv.style.height = D[3] + 'px';
				} else {
					// no canvas? don't split ...
					const D = split.bounds;
					outDiv.style.left = D[0] + 'px';
					outDiv.style.top = D[1] + 'px';
					outDiv.style.width = D[2] + 'px';
					outDiv.style.height = D[3] + 'px';
				}
			},
		}),
	}),
});
window.rootSplit = rootSplit;	// debugging
const app3DResize = e => {
	//hide/show the split if canvas is present
	// i'm 50/50 on giving the splits child divs themselves and not resizing based on the child bounds
	// and then i could dynamically add/remove this split ...
	canvasOutputSplit.divider.style.display = (editmode && canvas) ? 'block' : 'none';

	rootSplit.resizeBounds(0, 0, window.innerWidth, window.innerHeight);
};
window.addEventListener('resize', app3DResize);
refreshEditMode();	// will trigger app3DResize()





const closeCanvas = () => {
	canvas?.parentNode?.removeChild(canvas);
	canvas = undefined;
	app3DResize(); // refresh split
};

let loadPackagesForFile;	// testing this as a feature, but it's not used atm ...
const doRun = async () => {

	// also shut down cimgui if it was opened ...
	lua.run(`
print('testing shutdown of old imgui ctx...')
local ffi = require 'ffi'
local js = require 'js'
local luaJsScope = js.luaJsScope
if luaJsScope
and luaJsScope.imguiCtx
then
print('shutting down old imgui ctx', luaJsScope.imguiCtx)
	local ctx = ffi.cast('ImGuiContext*', luaJsScope.imguiCtx)
	local ig = require 'imgui'
	ig.ImGui_ImplOpenGL3_Shutdown()
	ig.ImGui_ImplSDL3_Shutdown()
	ig.igDestroyContext(luaJsScope.imguiCtx)
end
`);

	// we need to make sure the old setInterval is dead before starting the new one ...
	// ... or else the next update could kill us ...
	if (luaJsScope && luaJsScope.app3DMainInterval) {
		clearInterval(luaJsScope.app3DMainInterval);
		luaJsScope.app3DMainInterval = undefined;
	}


	document.title = runfile;

	//TODO maybe, if our run file is dif from the last run file then window.history.pushState() ?
	{
		const newParams = new URLSearchParams();
		newParams.set('file', runfile);
		newParams.set('dir', rundir);
		if (runargs) newParams.set('args', runargs);
		if (editmode) newParams.set('edit', editmode);
		const url = location.origin + location.pathname + '?' + newParams.toString();
		history.pushState({
			runfile : runfile,
			rundir : rundir,
			runargs : runargs,
		}, document.title, url);
	}

	closeCanvas();
	//if (lua) lua.close();	//tf why are all these essential functions hidden?

	// emscripten cleanup
	// every time I start up SDL stuff, emscripten installs some window event listeners
	// remove everything that emscripten already added:
	// only works in console ... retards trying to make code retard-proof , smh ...
	//const listeners = window.getEventListeners(window);
	const resetListeners = () => {
		// remove all listeners of these types
		removeAllElemEventListeners(window, ['beforeunload', 'blur', 'focus', 'keydown', 'keypress', 'keyup', 'resize']);

		// re-add my resize listener
		window.addEventListener('resize', app3DResize);	// now re-add mine
	};
	resetListeners();
	app3DResize();


	// make a new state
	lua.newState();
	// make a new js scope obj.... why not just use
	luaJsScope = {}
	luaJsScope.M = M;	// for when lua needs to access js's view of lua ... so far only used for getting emscripten builtin functions , namely `_emscripten_webgl_enable_extension`
	luaJsScope.FS = FS;	// lfs_ffi needs FS
	luaJsScope.loadPackagesForFile = loadPackagesForFile;	// me experimenting with deferring package load until it gets require()'d ..  stupid js async/await limitations prevent it because the js/w3c standards were made by not so clever individuals.
window.luaJsScope = luaJsScope;	// debugging
	luaJsScope.resetWindowListeners = () => {
		/*
		This is called right after SDL_CreateWindow, right after emscripten tries to take total control of your JS environment
		It overrides all key events, so that text fields outside the canvas no longer work.
		It also does nothing useful with window resizing.
		I'd like to keep its key events, but simply not throw them away.
		*/

		// let Lua tell us once the window is made to clear the Emscripten listeners once again
		// this gets our control back to DOM elements, but removes it from the canvas.  I want both.
		//resetListeners();

		// Remove emscripten's resize event.  what was it doing anyways?  I had to call SDL_SetWindowSize myself upon resize.
		removeAllElemEventListeners(window, ['resize']);
		window.addEventListener('resize', app3DResize);	// now re-add mine

		// save emscripten's window listeners
		const saveEmscriptenListeners = {};

		const windowListeners = eventListeners.get(window);
		if (windowListeners) {
			['beforeunload', 'blur', 'focus', 'keydown', 'keypress', 'keyup'].forEach(eventType => {
				const listenersForType = windowListeners[eventType];
				if (listenersForType) {
if (listenersForType.length != 1) {
	console.log(listenersForType);
	console.log('got irregular window event listener size back from emscripten -- something will probably go wrong');
}
					const listener = listenersForType[0];
					saveEmscriptenListeners[eventType] = listener.slice();
					//window.removeEventListener(eventType, ...listenArgs);
				}
			});
		}

		// click the canv
		canvas.blur();
		canvas.addEventListener('focus', e => {
			// enable/add all the emscripten events
			for (const [eventType, listener] of Object.entries(saveEmscriptenListeners)) {
				window.addEventListener(eventType, ...listener);
			}
		});
		canvas.addEventListener('blur', e => {
			// disable/remove all the emscripten events
			for (const [eventType, listener] of Object.entries(saveEmscriptenListeners)) {
				window.removeEventListener(eventType, ...listener);
			}
		});
		canvas.focus();
	};

	// helper function
	//  oh wait, javascript sucks
	// this will have to block
	//  but this cna't block, because lua can't block
	//  not without making every single thing in the js lua implementation async
	//  because javascript is a shit trash language.
	//
	// however I could have this async prompt for file
	//  and then return the file as a SDL event in the main loop ... hmm
	//
	// so now this
	luaJsScope.SDL_ShowOpenFileDialog = () => {
		const [input, onChangeCallbacks] = onUploadForPath(FS.cwd());
		onChangeCallbacks.push((e) => {
			const files = e.target.files;
			if (!files) {
			}
			const filename = files[0].name;
			// can't find file immediately... I have to wait for FS to reflect changes or something:
			setTimeout(() => {
				lua.run(`
local filename = ...
filename = filename and tostring(filename) or nil
local cb = require 'sdl.filectl'.__currentSDLShowOpenFileDialogCallback
if not cb then
	error("SDL_ShowOpenFileDialog: couldn't find callback")
end
cb(filename)
`, filename);
			}, 100);
		});
		input.addEventListener('cancel', (e) => {
			if (luaJsScope.currentSDLShowOpenFileDialogCallback) {
				// call this with null for filelist
				lua.run(`
local cb = require 'sdl.filectl'.__currentSDLShowOpenFileDialogCallback
if not cb then
	error("SDL_ShowOpenFileDialog: couldn't find callback")
end
cb(nil, nil, nil)
`);
			}
		});
	};

	luaJsScope.SDL_SaveFile = downloadFile;

	// Would be nice if emscripten's sdl lib had callbacks
	// I guess I can just wrap my own shim layer in
	// Sucks that I have to do this in each JS project that wants to use SDL ...
	// Looks like emscripten wants a canvas with id 'canvas' or something? idk
	// In my pure-lua implementation of ffi/sdl/etc I had this in SDL_CreateWindow
	canvas = Canvas({
		id : 'canvas',
		style : {
			position : 'absolute',
			userSelect : 'none',
		},

		// https://stackoverflow.com/a/55971481/2714073
		// how to stop emscripten from capturing all events
		// https://stackoverflow.com/a/46086615/2714073 -- my implementation is the eventListenrs stuff at the top, and the stuff in resetWindowListeners
		attrs : {
			tabindex : -1,
		},

		prependTo : document.body,
	});
	M.canvas = canvas;	// simple as that to make Emscripten work?  Yes but good luck resizing it.
	app3DResize();


	stdoutTA.value = '';

//console.log('before chdir to rundir', rundir,' cwd is', FS.cwd());

	// ofc you can't push extra args into the call, i guess you only can via global assignments?
	FS.chdir(rundir);

//console.log('after chdir to rundir', rundir,' cwd is', FS.cwd());

	// TODO HERE reset the Lua state altogether
	let args = [];
	try {
		args = runargs == '' ? [] : JSON.parse(runargs) || [];
	} catch (e) {
		console.log('failed to parse args as JSON:', e);
	}
	lua.run(`
-- store Lua objects in here that will be shared across JavaScript.
-- beats writing everything to window
local luaJsScope = ...

local ffi = require 'ffi'
local js = require 'js'
js.luaJsScope = luaJsScope
js.FS = luaJsScope.FS	-- hand this off for lfs_ffi
local window = js.global

-- this is only for redirecting errors to output
-- TODO find where in FS stderr to do this and get rid of this function
xpcall(function()
	function ffi.stringBuffer(s)
		local ptr = ffi.new('char[?]', #s+1)
		ffi.copy(ptr, s, #s)
		ptr[#s] = 0
		return ptr
	end

	local rundir = '`+rundir+`'
	local runfile = '`+runfile+`'
	_G.arg = {`+args.map(arg => '"'+arg+'"')+`}
	-- ok this has become the launcer of everything
	-- Lua 5.3
	-- TODO move this into main.js


	-- how about a 'require' listener that requests packages?
	-- but can we stall lua execution while a package loades?
	-- no.
	-- this will do a JS call to an async method.  the moment we do the JS request, it'll do an await, and this call will return a promise.
	-- if you want to wait on that promise then you'll have to make the lua-interop.js "call_func" async itself and await the "jsValue.apply" call.
	-- but this suffers the same, so you'll have to go into the Lua .c compiled code, find the metamethod invoker, and make that await with some kind of await on the c-call invocation results.
	-- and then markup its method with emscripten::async.
	-- and continue THROUGH TO EVERY SINGLE FUNCTION THAT ANY FUNCTION EVERY TOUCHES.
	-- until you realize that JavaScript is a shit langauge patched with even more shit and should be pulled out of every browser and set on fire.
	-- and that's why I'm hacking Lua into Browser in the first place.
	-- so no, this will not work, you need to load all your files up front before executing any of them.
	-- or ... use busy-loops.  Genius design there JS, genius design.
	--[[
	local oldRequire = _G.require
	local require = function(f, ...)
		f = f:gsub('%.', '/')
		-- search package.path's?
		-- or just assert they are set below (tho runtime could've changed them...)
		for path in package.path:gmatch'[^;]*' do
			local searchpath = path:gsub('%?', f)
			-- see if there's a package for searchpath
			luaJsScope:loadPackagesForFile(searchpath)
			-- and if there is then load it.
		end
		return oldRequire(f, ...)
	end
	_G.require = require
	--]]



	package.path = table.concat({
		'./?.lua',
		'/?.lua',
		'/?/?.lua',
	}, ';')

	bit = require 'bit'		-- provide a luajit-equivalent bit library for the Lua 5.4 operators

	-- TODO patching files instead of saferequire might be faster and cleaner

	local function saferequire(...)
		local args = table.pack(...)
		local result
		xpcall(function()
			result = require(table.unpack(args, args.n))
		end, function(err)
			print(err..'\\n'..debug.traceback())
		end)
		return result
	end

	-- ext.timer's getTime() uses gettimeofday because of its high resolution
	-- but emscripten craps that all the way down to the 1 second resolution
	-- so ...
	local extTimer = saferequire 'ext.timer'
	if extTimer then
		extTimer.getTime = function()
			return js.global.Date.now() / 1000
		end
	end

	-- emscripten's own gl / glsl versioning are so horrid that how about we patch in the getters here instead of rewriting all my gl libraries to deal with them?
	-- but if I require them then it'll do the GL version test, which I want to override ... hmm ...
	-- TODO just build my own competing wasm libraries to emscripten's

	-- set to emscripten's libpng version
	local imagePng = saferequire 'image.luajit.png'
	if imagePng then
		imagePng.libpngVersion = '1.6.18'
	end

	local SDLApp = saferequire 'sdl.app'
	if SDLApp then
		-- force emscripten to yield sometimes
		SDLApp.postUpdate = function()
			coroutine.yield()
		end

		-- let main-js know when the SDL window is created, so that we can send it resize events:
		local oldSDLAppInitWindow = SDLApp.initWindow
		function SDLApp:initWindow(...)
			local sdl = require 'sdl'

			--[[
			-- In my sdl.app implementation I have it calling sdl.SDL_CreateWindow
			-- This works for desktop GL, Vulkan, and WebGPU Dawn
			-- However it doesn't for Emscripten SDL3
			oldSDLAppInitWindow(self, ...)
			--]]
			-- [[
			-- What does work for Emscripten SDL3 is SDL_CreateWindowAndRenderer
			-- however this gives a warning for desktop GL and it errors altogether for Vulkan
			-- so I'll just do the Emscripten-safe method here:
			self.windowPtr = ffi.new'SDL_Window*[1]'
			self.rendererPtr = ffi.new'SDL_Renderer*[1]'
			self.sdlAssert(sdl.SDL_CreateWindowAndRenderer(
				self.title,
				self.width,
				self.height,
				self.sdlCreateWindowFlags,
				self.windowPtr,
				self.rendererPtr))
			self.window = self.windowPtr[0]
			self.renderer = self.rendererPtr[0]
			self.windowPtr = nil
			self.rendererPtr = nil
print('SDL3App self.window', self.window)
print('SDL3App self.renderer', self.renderer)
			--]]

			-- welp seems now in SDL3 emscripten that SDL_CreateWindowAndRenderer inits default clear color to white, so reset it.
			require'gl'.glClearColor(0,0,0,0)

			luaJsScope.sdlWindow = tonumber(ffi.cast('intptr_t', self.window))

			-- TODO what if it's more than 32bit ...
			-- I need a function for converting lua_touserdata / lua pointers overall to WASM addresses for just this reason.
			luaJsScope:resetWindowListeners()
		end
	end

	local glsetup = saferequire 'gl.setup'
	if glsetup then
		glsetup.default = 'OpenGLES3'
	end

	local GLApp = saferequire 'gl.app'
	if GLApp then
		-- [[ insert a yield into the main loop
		function GLApp:postUpdate()
			local sdl = require 'sdl'
			sdl.SDL_GL_SwapWindow(self.window)
			coroutine.yield()
		end
		--]]
		-- [[ but if you do that then any app that overrides GLApp.postUpdate (like numo9) will stall forever
		-- so here is a deeper override:
		-- and this works for numo9 but why is it freezing up for everything else (that worked for above)?
		-- so I guess use both?
		local oldsdl = require 'sdl'
		local sdl = setmetatable({
			SDL_GL_SwapWindow = function(...)
				coroutine.yield()
				return oldsdl.SDL_GL_SwapWindow(...)
			end,
		}, {__index=oldsdl})
		package.loaded['sdl'] = sdl
		package.loaded['sdl.sdl'] = sdl
		package.loaded['sdl.ffi.sdl2'] = sdl
		package.loaded['sdl.ffi.sdl3'] = sdl
		-- and if we do this then no need to re-yield within SDLApp.postUpdate so restore it to nothing...
		if SDLApp then
			SDLApp.postUpdate = function() end
		end
		--]]

		-- same as SDLApp, GLApp's initWindow's creating GL context works on desktop GL, vulkan, webgpu
		-- but not in emscripten, so ...
		-- this is the same as GLApp:initWindow except using the SDL_GL_GetCurrentContext to get the sdlCtx
		function GLApp:initWindow()
			local sdl = require 'sdl'
			self:sdlGLSetAttributes()
			GLApp.super.initWindow(self)

			self.sdlCtx = sdl.SDL_GL_GetCurrentContext()
print('GLApp self.sdlCtx', self.sdlCtx)

			sdl.SDL_GL_SetSwapInterval(0)

			-- NOTICE in GLES this isn't until 3.2, so not webgl2 <-> gles3.0 ...
			if self.gldebug then
				self.glDebugCallback = function(source, gltype, id, severity, length, message, userParam)
					print('!!! glDebugCallback source='..tostring(source)
						..' gltype='..tostring(gltype)
						..' id='..tostring(id)
						..' severity='..tostring(severity)
						..' '..(message == nil and 'nil' or ffi.string(message, length))
					)
					print(debug.traceback())
				end
				self.glDebugClosure = ffi.cast('GLDEBUGPROC', self.glDebugCallback)

				gl.glDebugMessageCallback(self.glDebugClosure, nil)
				gl.glDebugMessageControl(gl.GL_DONT_CARE, gl.GL_DONT_CARE, gl.GL_DONT_CARE, 0, nil, gl.GL_TRUE)
				gl.glEnable(gl.GL_DEBUG_OUTPUT)
				gl.glEnable(gl.GL_DEBUG_OUTPUT_SYNCHRONOUS)
			end

			if self.initGL then self:initGL() end
		end
	end

	local ImGuiApp = saferequire 'imgui.app'
	if ImGuiApp then
		local oldImGuiApp_initGL = ImGuiApp.initGL
		function ImGuiApp:initGL(...)
			local result = table.pack(oldImGuiApp_initGL(self, ...))
print('ImGuiApp self.imguiCtx', self.imguiCtx)
			-- hmm, how to save this between js->lua calls ...
			luaJsScope.imguiCtx = tonumber(ffi.cast('intptr_t', self.imguiCtx))
			return table.unpack(result, result.n)
		end
	end

	-- If it's a langfix file then route it through langfix ...
	-- TODO this here or outside the lua.run() or indicate in the UI or flags?
	if runfile:sub(-4) == '.rua' then
print'running langfix...'
		table.insert(arg, 1, '/'..rundir..'/'..runfile)
		rundir = 'langfix'
		runfile = 'run.lua'
	end


	local fn = '/'..rundir..'/'..runfile
	arg[0] = fn
	local __SDLMainLuaThread = coroutine.create(function()
		assert(loadfile(fn))(table.unpack(arg))
	end)

	local interval
	local function tryToResume()
		--coroutine.assertresume(__SDLMainLuaThread)
		if coroutine.status(__SDLMainLuaThread) == 'dead' then return false, 'dead' end
		local res, err = coroutine.resume(__SDLMainLuaThread)
		if not res then
			print('__SDLMainLuaThread coroutine.resume failed.')
			print(err)
			print(debug.traceback(__SDLMainLuaThread))
			luaJsScope.app3DMainInterval = nil
			window:clearInterval(interval)
		end
	end

	tryToResume()

	-- set up main loop
	-- TOOD use requestAnimationFrame instead
	interval = window:setInterval(function()
		-- also in SDL_PollEvent, tho I could just route it through GLApp:update ...
		tryToResume()
	end, 10)

	luaJsScope.app3DMainInterval = interval

end, function(err)
	print(err)
	print(debug.traceback())
end)
`, luaJsScope);
};



/////////////////// now that the editor is set up, load the files ///////////////////



{
	// shim layer filesystem stuff here:
	// init shim layer per package upon load ...
	// this way if we don't request audio then we don't need to shim audio until maybe someday it is requested
	const onLoadPackageCallbacks = {
		ext : () => {
			// override ext.gcmem since emscripten's dlsym is having trouble finding its own malloc and free ...
			FS.writeFile('/ext/gcmem.lua', `
local ffi = require 'ffi'
return {
	new = function(T, n)
		n = math.floor(tonumber(n))			-- get rid of pesky decimals ...
		return ffi.new(T..'['..n..']')		-- no mem leaks here? no ref->0 and immediately free?
	end,
	free = function(ptr)
		-- TODO M._free(ptr)
	end,
}
`, {encoding:'utf8'});
		},
		audio : () => {
			FS.writeFile('/audio/currentsystem.lua', `return 'null'\n`, {encoding:'binary'});
		},
		complex : () => {
			// remove ffi check from complex
			FS.writeFile(
				'/complex/complex.lua',
				FS.readFile('/complex/complex.lua', {encoding:'utf8'}).replace(` = pcall(require, 'ffi')`, ``),
				{encoding:'binary'});
		},
		gl : () => {
			// gl/ffi/Browser/OpenGL.lua is copied from this project
			// gl/ffi/Browser/OpenGLES3.lua is copied from this project
			// gl/ffi/OpenGL.lua looks for Browser/OpenGL.lua
			// gl/ffi/OpenGLES3.lua does not but should, because it has GLES3.2 defs that WebGL2 cannot handle
			// so here copy gl/ffi/Browser/OpenGLES3.lua over gl/ffi/OpenGLES3.lua
			FS.writeFile(
				'/gl/ffi/OpenGLES3.lua',
				FS.readFile('/gl/ffi/Browser/OpenGLES3.lua', {encoding:'utf8'}),
				{encoding:'binary'});
			// same trick for EGL
			FS.writeFile(
				'/gl/ffi/EGL.lua',
				FS.readFile('/gl/ffi/Browser/EGL.lua', {encoding:'utf8'}),
				{encoding:'binary'});
		},
		sdl : () => {
			FS.writeFile(
				'/sdl/filectl.lua',
`
local M = {}

local class = require 'ext.class'
local path = require 'ext.path'

local OpenControl = class()
M.Open = OpenControl

function OpenControl:init(window)
end

function OpenControl:show()
	M.__currentSDLShowOpenFileDialogCallback = function(fn)
		self.gotfn = fn
	end

	require 'js'.luaJsScope.SDL_ShowOpenFileDialog()
end

function OpenControl:check(callback)
	if self.gotfn then
		local fn = self.gotfn
		self.gotfn = nil
		callback(fn)
	end
end


local SaveControl = class()
M.Save = SaveControl

function SaveControl:init(window)
end

-- ok in the desktop world, this pops up and waits for user response to get a filename,
-- then check() next runs when one is picked
-- but in js world, this will simply flag to 'check' that it's ready
-- the filename will be a temp file
-- check() will fill it
-- and then the browser will download it
function SaveControl:show()
	self.checkReady = true
end

function SaveControl:check(callback)
	if self.checkReady then
		self.checkReady = nil	-- just run once
		local fn = os.tmpname()
		callback(fn)
		-- assume the function is populated
		-- and download it
		local luaJsScope = require 'js'.luaJsScope
		luaJsScope:SDL_SaveFile(fn, path(fn):getname())
		os.remove(fn)
	end
end


return M
`,
				{encoding:'binary'});
		},
	};

	const pkgsLoading = {};	// insert upon request so we don't get duplicate requests
	const pkgsLoaded = {};
	// maybe I'll need another structure for when load is finished?
	// TODO filesystem listener that handles GUI
	// then dont bother with this "AddToGUI" stuff, just read and write to filesystem
	const loadPackageAndAddToGUI = (pkgname, pkg) => {
		if (pkgsLoading[pkgname]) {
			return true;	// will promises get mad?
			// TODO here wait until pkgsLoaded[pkgname] triggers or something.
		}
		pkgsLoading[pkgname] = true;
//console.log('pkgname', pkgname);
//console.log('pkg', pkg);
//console.log('pkg.map', pkg.map);
		if (pkg === false) return false;
		return addPackage(FS, pkg, path => {
			// upon file finished ... create a fileInfoForPath[] for the file/parent-folders

			const parts = path.split('/');
			let parentPath = '/';
			let parentFileInfo = fileInfoForPath[parentPath];
//console.log('/', parentFileInfo);
			for (let i = 0; i < parts.length; ++i) {
				const nextPath = '/'+parts.slice(0, i+1).join('/');
				const filename = parts[i];
//console.log('i', i, 'nextPath', nextPath, 'filename', filename, fileInfoForPath[nextPath]);
				if (fileInfoForPath[nextPath]) {
//console.log("found prev nextPath fileinfo: "+nextPath);
				} else {
//console.log('makeFileDiv', nextPath, filename, parentFileInfo);
					makeFileDiv(nextPath, filename, parentFileInfo);
					parentFileInfo.sortChildren();
					if (!fileInfoForPath[nextPath]) {
						console.log("!!!WARNING!!! couldn't find nextPath fileinfo", nextPath);
					}
				}
				parentFileInfo = fileInfoForPath[nextPath];
			}
		}).then(() => {
			// see if there's a shim layer for main-js to work
			const shim = onLoadPackageCallbacks[pkgname];
			if (shim) shim();

			pkgsLoaded[pkgname] = true;
		});
	};

	const luaPackages = {};	// populate as we load distinfo's

	//push local main-js package
	luaPackages['<app3d-builtin>'] = [
		{
			from : './gl/ffi/Browser',
			to : 'gl/ffi/Browser',
			files : [
				'EGL.lua',
				'OpenGL.lua',
				'OpenGLES3.lua',
			],
		},
		{
			from : './tests',
			to : 'gl/tests',
			files : [
				'test-js.lua',
				'test-ffi.lua',
			],
		},
		{
			from : './gui',
			to : 'gui',
			files : [
				'Roboto-Regular.ttf',
			],
		}
	];
	luaPackages['ffi'] = [
		{
			from : './ffi',
			to : 'ffi',
			files : [
				'load.lua',
				'libwrapper.lua',
				'req.lua',
			],
		},
		{
			from : './ffi/Browser/c',
			to : 'ffi/Browser/c',
			files : [
				'ctype.lua',
				'errno.lua',
				'inttypes.lua',
				'limits.lua',
				'math.lua',
				'setjmp.lua',
				'stdarg.lua',
				'stdbool.lua',
				'stddef.lua',
				'stdint.lua',
				'stdio.lua',
				'stdlib.lua',
				'string.lua',
				'time.lua',
				'wchar.lua',
			],
		},
		{
			from : './ffi/Browser/c/sys',
			to : 'ffi/Browser/c/sys',
			files : [
				'time.lua',
				'types.lua',
			],
		},
	];
	luaPackages['lfs_ffi'] = [
		{
			from : './lfs_ffi',
			to : 'lfs_ffi',
			files : [
				'lfs_ffi.lua',
			],
		},
	];
	luaPackages['clip'] = [
		{
			from : './clip',
			to : 'clip',
			files : [
				'clip.lua',
			],
		},
	];

	const findPackageForFile = searchFilePath => {
		const pkginfos = [];
//console.log('findPackageForFile', searchFilePath);
		if (searchFilePath.substring(0, 2) == './') {
			searchFilePath = FS.cwd() + searchFilePath.substring(1);
//console.log('findPackageForFile after rel repl', searchFilePath);
		}
		if (searchFilePath[0] != '/') throw "absolute paths only";
		searchFilePath = searchFilePath.substring(1);
//console.log('findPackageForFile abs path', searchFilePath);
		for (let [pkgname, pkg] of Object.entries(luaPackages)) {
			if (pkg === false) continue;
			for (let folder of pkg) {
				for (let file of folder.files) {
					const thisFilePath = folder.to+'/'+file;
					// TODO just store file path => package map
//console.log('checking', folder.to, '/', file);
					if (thisFilePath == searchFilePath) {
						pkginfos.push({pkg:pkg, pkgname:pkgname});
					}
				}
			}
		}
		return pkginfos;
	};

	// [Currently Disabled]
	// In the deferred-loading require() method code this is called from Lua.
	// If we make it 'async' then as soon as it awaits, it will return to Lua empty-handed, and Lua can't await, and nobody in JS can await, because they're all passive-aggressive just waiting for someone else to do the actual work and make a decent language.
	// So how to get around that?
	// With busy loops.
	// That's right, busy loops.
	const loadPackagesForFile_async = async (searchFilePath) => {
//console.log("loadPackagesForFile() requesting file", searchFilePath);
		const pkginfos = findPackageForFile(searchFilePath);
//console.log('loadPackagesForFile() found in package', pkginfos);

		// how come this line returns before the function ends?
		// TODO await causes a "generic error" ... smh ...
		/// ... and it goes straight to the console, no problems reported here
		// and then this function returns.  smh.
		await Promise.all(pkginfos.map(pkginfo =>
			loadPackageAndAddToGUI(pkginfo.pkgname, pkginfo.pkg)
		));

		// TODO only here re-enable the newly added UI's
//console.log('loadPackagesForFile() done');
	};
	loadPackagesForFile = (searchFilePath) => {
throw 'TODO';
		const p = loadPackagesForFile_async(searchFilePath);
		while (!p.resolved) {
			// wait and hope we aren't the ones blocking (we will block, and that'll prevent the promise from resolving)
			//
		}
		return p.results;
	};

	//make a temp, initial state for handling loading lua scripts
	lua.newState();

	await Promise.all([
		loadDistInfoPackageAndDeps(runpkgname, luaPackages, lua),
		loadDistInfoPackageAndDeps('langfix', luaPackages, lua),	// .rua needs this always
		// honestly any other packages that the lua.run above are dependent on should go here
	]);

	// TODO to assert that the base dir is the lua-package.js entry name?
	// but that won't be true for preloaded packages ...
//console.log("looking for package of",rundir+'/'+runfile);
	const runPkgInfo = findPackageForFile(rundir+'/'+runfile)[0]
		// should I throw if they give me a bad rundir/runfile?  or meh? idk?
		|| (() => { throw "failed to find package for file "+rundir+'/'+runfile; })();
	const runPkg = runPkgInfo.pkg;
	const runPkgName = runPkgInfo.pkgname;
//console.log('runPkgInfo', runPkgInfo);

	const packageRequestedToLoad = Object.keys(luaPackages);

	//push all other packages
	await Promise.all(packageRequestedToLoad.map(pkgname => {
		const pkg = luaPackages[pkgname];
		if (pkg === false) return pkg;
		return loadPackageAndAddToGUI(pkgname, pkg)
		.then(() => {
			// see if this is our on-edit file?
			// should rundir start with a / or not?

			if (pkg === runPkg) {
				// TODO once the file has loaded - and grey out the run button until all initial packages are loaded
				// only once the file has loaded ... and it's the one we want to run ...
				// make sure to do this after initializing the Splits / editor UI, in case we need to popup the editor
				// in fact, why not do this within doRun?
				setEditorFilePath(rundir+'/'+runfile);
			}

			// see if this is our run-on-load file?
			// or not?
			// for that, make sure all packages are loaded first.
		});
	}));
	// all init packages loaded

	// only new enable all fileInfoDiv's
	// but that's not so straightforward - gotta disable all A's in the div children
	enableAndClearLoadingFileInfos();

	if (rundir && runfile) {
		// once all our initial files have loaded - if we want to run something then run it:

		// TODO once the file has loaded - and grey out the run button until all initial packages are loaded
		// only once the file has loaded ... and it's the one we want to run ...
		// make sure to do this after initializing the Splits / editor UI, in case we need to popup the editor
		// in fact, why not do this within doRun?
		//setEditorFilePath(rundir+'/'+runfile);

		// push initial state ...
		const newParams = new URLSearchParams();
		newParams.set('file', runfile);
		newParams.set('dir', rundir);
		newParams.set('args', runargs);
		if (editmode) newParams.set('edit', editmode);
		const url = location.origin + location.pathname + '?' + newParams.toString();
		history.pushState({
			runfile : runfile,
			rundir : rundir,
			runargs : runargs,
		}, document.title, url);

//console.log('about to run, cwd is', FS.cwd());

		// TODO only once the file has loaded ... and it's the one we want to run ...
		await doRun();
	}

	// TODO and now provide buttons for all non-init packages ...
	//const rootDiv = fileInfoForPath['/'].childrenDiv; //attach here and sort to intersperse load buttons and dirs
	const rootDiv = fsDiv;								// attach here to place at the end
	const loadButtons = {};
	for (let pkgname of packageNames) {
		if (luaPackages[pkgname] !== undefined) {
//console.log('already added', pkgname);
			continue;
		}
//console.log('adding button for', pkgname);
		loadButtons[pkgname] = Button({
			innerText : pkgname+'...',
			appendTo : rootDiv,
			style : {
				display : 'block',
				backgroundColor : '#000000',
				color : '#ffffff',
			},
			events : {
				click : async (e) => {
					const oldPkgNames = new Set(Object.keys(luaPackages));
					await loadDistInfoPackageAndDeps(pkgname, luaPackages, lua);
					const newPkgNames = new Set(Object.keys(luaPackages));
					const promises = [];
					for (let newPkgName of newPkgNames) {
						if (oldPkgNames.has(newPkgName)) continue;
						const pkg = luaPackages[newPkgName];
						luaPackages[newPkgName] = pkg;
						if (!loadButtons[newPkgName]) {	// TODO when would this condition happen ...
							console.log("tried and failed to remove loadButton for package", newPkgName);
						} else {
							removeFromParent(loadButtons[newPkgName]);
						}
						promises.push(loadPackageAndAddToGUI(newPkgName, pkg));
					}
					await Promise.all(promises);

					// only now, enable all fileInfoDiv's
					// but that's not so straightforward - gotta disable all A's in the div children
					enableAndClearLoadingFileInfos();
				},
			},
		});
	}
	//fileInfoForPath['/'].sortChildren();	// do this if you interspersed
}
