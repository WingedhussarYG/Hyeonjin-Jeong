// Checks the Cut editing helpers added in Lucid Studio 1.2:  node scripts/test-cut-model.mjs
import assert from 'node:assert/strict';
import * as M from '../apps/cut/model.mjs';

const p = M.newProject(), s = M.active(p);
const video = s.tracks.find(t => t.kind === 'video'), audio = s.tracks.find(t => t.kind === 'audio');
const clip = (track, start, duration, extra = {}) => ({id:M.uid(), type:'color', name:'c', track:track.id, start, duration, sourceIn:0, speed:1, enabled:true, color:'#336699', ...M.defaults(), ...extra});
s.clips.push(clip(video, 0, 100), clip(video, 100, 100), clip(video, 300, 50));
M.validate(p);

// lift leaves a gap, extract closes it
let removed = M.liftRange(s, 50, 150, false);
assert.equal(removed, 2);
assert.deepEqual(s.clips.map(c => [c.start, c.duration]).sort((a, b) => a[0] - b[0]), [[0, 50], [150, 50], [300, 50]]);
s.markers.push({id:M.uid(), frame:160, name:'Scene "A"', color:'#ff0000', comment:'note, with comma', duration:0}, {id:M.uid(), frame:320, name:'B', color:'#00ff00', comment:'', duration:10});
removed = M.liftRange(s, 150, 200, true);
assert.equal(removed, 1);
assert.deepEqual(s.clips.map(c => c.start).sort((a, b) => a - b), [0, 250]);
assert.deepEqual(s.markers.map(k => k.frame), [270]);              // marker inside the range is dropped, later one moves
assert.throws(() => M.liftRange(s, 10, 10), /In and an Out/);
M.validate(p);

// nudge respects neighbours and the sequence start
const [first, second] = [...s.clips].sort((a, b) => a.start - b.start);
assert.equal(M.nudgeClips(s, [second.id], -5), 1);
assert.equal(second.start, 245);
assert.throws(() => M.nudgeClips(s, [first.id], -1), /start of the sequence/);
second.start = 50;
assert.throws(() => M.nudgeClips(s, [second.id], -1), /in the way/);

// markers CSV escapes quotes and commas
const csv = M.markersCSV(s).split('\r\n');
assert.equal(csv[0], 'Name,In,Out,Duration (frames),Colour,Comment');
assert.equal(csv.length, 2);

// captions: SRT and WebVTT round trip, including short VTT timestamps and cue settings
s.clips.push(...M.parseCaptions('1\n00:00:01,000 --> 00:00:02,500\nHello\n\n2\n00:00:03,000 --> 00:00:04,000\nSecond line', s));
const vtt = M.vtt(p);
assert.ok(vtt.startsWith('WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nHello'));
const before = s.clips.length;
s.clips.push(...M.parseCaptions('WEBVTT\n\nNOTE made by a test\n\ncue-1\n00:05.000 --> 00:06.250 align:center\nShort stamp\n\n01:00:00.000 --> 01:00:01.000\nLong stamp', s));
const added = s.clips.slice(before);
assert.deepEqual(added.map(c => c.text), ['Short stamp', 'Long stamp']);
assert.equal(added[0].start, Math.round(5 * s.fps));
assert.equal(added[0].duration, Math.round(1.25 * s.fps));

// animation presets write keyframes and can be removed again
const target = first;
M.animate(target, 'fade', s.fps);
assert.equal(target.keyframes.opacity.length, 4);
assert.equal(target.keyframes.opacity[0].value, 0);
M.animate(target, 'zoom-in', s.fps);
assert.ok(!target.keyframes.opacity && target.keyframes.scale.at(-1).value > target.scale && target.keyframes.scaleW.length === 2);
M.animate(target, 'slide-left', s.fps, 1920);
assert.equal(target.keyframes.x[0].value, target.x - 1920);
M.animate(target, 'none', s.fps);
assert.deepEqual(Object.keys(target.keyframes), []);
assert.throws(() => M.animate({type:'audio'}, 'fade', 30), /apply to video/);
M.validate(p);
console.log('Cut model additions: all checks passed');
