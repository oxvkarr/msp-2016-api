























































const amfjs = require('amfjs');

class FacePartAmf {
  constructor({ id, swf, name, sortorder }, idFieldName) {
    const obj = Object.create(amfjs.Serializable.prototype);
    obj.__class = '';
    obj.SWF = swf;
    obj.Name = name;
    obj.DiamondsPrice = 0;
    obj.Price = 0;
    obj.Vip = 0;
    obj.DragonBone = 1;
    obj.Discount = 0;
    obj.isNew = 0;
    obj.sortorder = sortorder;
    obj.RegNewUser = 3;
    obj.SkinId = 0;
    obj.DefaultColors = null;
    obj.hidden = 0;
    obj.lastNewTagDate = null;
    obj[idFieldName] = id;
    return obj;
  }
}

class Eye extends FacePartAmf {
  constructor(opts) {
    return super(opts, 'EyeId');
  }
}

class Nose extends FacePartAmf {
  constructor(opts) {
    return super(opts, 'NoseId');
  }
}

class Mouth extends FacePartAmf {
  constructor(opts) {
    return super(opts, 'MouthId');
  }
}

module.exports = { Eye, Nose, Mouth };
