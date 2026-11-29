



















const fs = require('fs');
const path = require('path');


const ART_FILE = '(skeleton\\.json|texture\\.json|texture\\.dbswf)';
const ART_URL = new RegExp(`^/(assets/)?swf/bonsters/(.+)/${ART_FILE}$`, 'i');



const FALLBACK_STAGES = ['1', '2', '3', '0'];





function createBonsterArtFallback(root, note = () => {}) {


  const skeletons = new Map();

  const stageOf = (name) => name.slice(-1);
  const stemOf = (name) => name.slice(0, -1);



  const dirWithArt = (folder, stage) => {
    const dir = path.join(root, `${stemOf(folder)}${stage}`);
    return fs.existsSync(path.join(dir, 'skeleton.json')) ? dir : null;
  };

  const skeletonFor = (dir, wantedStage) => {
    const file = path.join(dir, 'skeleton.json');
    const asked = `${file}|${wantedStage}`;
    if (skeletons.has(asked)) return skeletons.get(asked);
    let bytes = null;
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      for (const armature of Array.isArray(data.armature) ? data.armature : []) {
        const name = String(armature.name || '');
        if (/^\d$/.test(stageOf(name))) armature.name = `${stemOf(name)}${wantedStage}`;
      }
      bytes = Buffer.from(JSON.stringify(data), 'utf8');
    } catch (error) {
      note(`${file} unreadable: ${error.message}`);
    }
    skeletons.set(asked, bytes);
    return bytes;
  };

  const artFile = (dir, file) => {
    const found = path.join(dir, file);
    return fs.existsSync(found) ? fs.readFileSync(found) : null;
  };

  return function bonsterArtFallback(req, res, next) {
    const folder = req.params[1];
    const file = req.params[2];
    const wanted = stageOf(folder);
    if (!/^\d$/.test(wanted)) return next();
    if (fs.existsSync(path.join(root, folder, file))) return next();
    for (const stage of FALLBACK_STAGES) {
      if (stage === wanted) continue;
      const dir = dirWithArt(folder, stage);
      if (!dir) continue;
      const bytes = file === 'skeleton.json' ? skeletonFor(dir, wanted) : artFile(dir, file);
      if (!bytes) continue;
      note(`${folder}/${file} has no stage ${wanted} art - drew stage ${stage} instead`);
      return res.status(200)
        .type(file === 'texture.dbswf' ? 'application/x-shockwave-flash' : 'application/json')
        .set('Cache-Control', 'no-cache')
        .send(bytes);
    }
    note(`${folder}/${file} - no stage of this species has art on the box`);
    return next();
  };
}

module.exports = { ART_URL, createBonsterArtFallback };
