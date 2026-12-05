import {currentProgram,programURL} from './programs.js';
location.replace(programURL(currentProgram(),new URLSearchParams(location.search).get('transfer')));
