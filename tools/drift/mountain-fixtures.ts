import haruna from '../../public/assets/places/haruna/v1/survey.json';
import rastro from '../../public/assets/places/rastro/v1/survey.json';
import fafe from '../../public/assets/places/fafe/v1/survey.json';
import { installTrack } from '../../src/app/services/challenges/mountain/mountain-tracks';

installTrack('haruna', haruna);
installTrack('rastro', rastro);
installTrack('fafe', fafe);
