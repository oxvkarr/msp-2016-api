
















const BASE = {
  chunkSize: 60000,
  ackWindow: 2500000,
  framing: 'amf0',
  commandObject: 'null',
  handshake: 'echo',
};

const ANSWERS = [
  Object.assign({ name: 'default' }, BASE),
  Object.assign({}, BASE, { name: 'chunk-4096', chunkSize: 4096, ackWindow: 250000 }),
  Object.assign({}, BASE, { name: 'chunk-128', chunkSize: 128 }),
  Object.assign({}, BASE, { name: 'amf3-framed', framing: 'amf3' }),
  Object.assign({}, BASE, { name: 'fms-command-object', commandObject: 'fms-ver' }),
  Object.assign({}, BASE, { name: 'digest-handshake', handshake: 'digest' }),
];

const rotation = process.env.MSP_RTMP_ANSWERS === '1' ? ANSWERS.length : 0;
const pinned = ANSWERS.find((answer) => answer.name === process.env.MSP_RTMP_ANSWER);
let served = 0;

 
function connectAnswerFor() {
  if (pinned) return pinned;
  if (!rotation) return ANSWERS[0];
  const answer = ANSWERS[served % rotation];
  served += 1;
  return answer;
}

module.exports = { ANSWERS, connectAnswerFor };
