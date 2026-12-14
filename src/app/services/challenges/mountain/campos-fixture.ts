import survey from './sp123.geojson.json';
import ascent from './sp123-up.geojson.json';
import pilot from './campos-pilot.json';
import terrain from './sp123-terrain.json';
import { installCampos } from './campos-data';

installCampos(survey, ascent, terrain, pilot);
