interface Stop {
  name: string;
  street?: string;
  x: number;
  y: number;
  z: number;
  metres: number;
  shelterX: number;
  shelterZ: number;
  heading: number;
  wide: boolean;
}

const circuits: { name: string; stops: Stop[] }[] = [
  { name: 'Capivari', stops: [
    { name: 'Capivari', street: 'Rua Engenheiro Diogo de Carvalho', x: 7908.1, y: 967.7, z: -48815.2, metres: 271, shelterX: 7906.52, shelterZ: -48820.57, heading: -1.289, wide: true },
    { name: 'Comércio', street: 'Avenida Doutor Paulo Ribas', x: 7919, y: 967.8, z: -48399.3, metres: 497, shelterX: 7912.86, shelterZ: -48400.41, heading: -0.172, wide: true },
    { name: 'Alameda', street: 'Avenida Doutor Paulo Ribas', x: 8046.3, y: 968.7, z: -48633.9, metres: 1044, shelterX: 8046.59, shelterZ: -48628.30, heading: 1.653, wide: true },
    { name: 'Vila Leste', street: 'Rua Marconde Machado', x: 8346.9, y: 974.8, z: -48780.2, metres: 915, shelterX: 8343.67, shelterZ: -48775.58, heading: 0.957, wide: true },
    { name: 'Chocolateria', street: 'Rua Marconde Machado', x: 8289.8, y: 971.8, z: -48819.2, metres: 619, shelterX: 8286.76, shelterZ: -48814.47, heading: 0.992, wide: true },
    { name: 'Galerias', street: 'Rua Marconde Machado', x: 8173.51, y: 963.59, z: -48864.23, metres: 680, shelterX: 8173.71, shelterZ: -48871.08, heading: -1.599, wide: true },
  ] },
  { name: 'Serra', stops: [
    { name: 'Serra 01', street: 'Avenida Alto da Boa Vista', x: 2500.17, y: 1124.10, z: -47385.69, metres: 7244, shelterX: 2483.96, shelterZ: -47382.07, heading: 0.227, wide: false },
    { name: 'Serra 02', street: 'Avenida Matheus da Costa Pinto', x: 2621.00, y: 1018.22, z: -45678.07, metres: 3924, shelterX: 2618.95, shelterZ: -45684.60, heading: -1.267, wide: false },
    { name: 'Serra 03', street: 'Avenida Doutor Januário Miraglia', x: 4469.57, y: 990.37, z: -45897.85, metres: 2403, shelterX: 4474.67, shelterZ: -45886.05, heading: 1.954, wide: false },
    { name: 'Serra 04', street: 'Avenida Treze de Junho', x: 4259.05, y: 1026.89, z: -46280.32, metres: 915, shelterX: 4266.31, shelterZ: -46284.93, heading: 3.077, wide: true },
    { name: 'Serra 05', street: 'Rua Francisco Inacio de Lima', x: 5673.00, y: 980.76, z: -47855.49, metres: 3231, shelterX: 5672.52, shelterZ: -47838.67, heading: 1.542, wide: false },
    { name: 'Serra 06', x: 5646.60, y: 1021.22, z: -48636.66, metres: 968, shelterX: 5653.58, shelterZ: -48637.79, heading: 3.305, wide: false },
  ] },
  { name: 'Centro', stops: [
    { name: 'Centro 01', street: 'Rua Brigadeiro Jordão', x: 4966.63, y: 984.00, z: -46051.45, metres: 367, shelterX: 4971.97, shelterZ: -46047.12, heading: 2.461, wide: false },
    { name: 'Centro 02', street: 'Rua Brigadeiro Jordão', x: 5042.84, y: 982.32, z: -46145.56, metres: 121, shelterX: 5048.17, shelterZ: -46141.23, heading: 2.460, wide: true },
    { name: 'Centro 03', street: 'Rua Brigadeiro Jordão', x: 5215.95, y: 990.13, z: -46348.35, metres: 267, shelterX: 5221.12, shelterZ: -46343.82, heading: 2.422, wide: true },
    { name: 'Centro 04', street: 'Rua Monsenhor José Vita', x: 5306.73, y: 988.88, z: -46103.06, metres: 547, shelterX: 5303.49, shelterZ: -46095.92, heading: 1.021, wide: true },
    { name: 'Centro 05', street: 'Rua Doutor Francisco Castro', x: 5326.91, y: 994.45, z: -46224.06, metres: 181, shelterX: 5322.17, shelterZ: -46218.87, heading: 0.834, wide: true },
    { name: 'Centro 06', street: 'Rua Inácio Caetano', x: 5089.68, y: 985.70, z: -46019.78, metres: 656, shelterX: 5084.41, shelterZ: -46024.18, heading: -0.696, wide: true },
  ] },
  { name: 'Jardins', stops: [
    { name: 'Jardins 01', street: 'Rua Dora Ligia Richieri', x: 5827.29, y: 984.81, z: -46681.24, metres: 428, shelterX: 5843.11, shelterZ: -46679.79, heading: -3.168, wide: false },
    { name: 'Jardins 02', street: 'Rua Mário Cristol Donha', x: 6208.04, y: 988.86, z: -47170.75, metres: 805, shelterX: 6214.68, shelterZ: -47171.77, heading: 3.300, wide: false },
    { name: 'Jardins 03', street: 'Rua Joaquim Correa Cinta', x: 5968.05, y: 983.55, z: -46732.48, metres: 1629, shelterX: 5960.46, shelterZ: -46731.28, heading: 0.504, wide: false },
    { name: 'Jardins 04', street: 'Avenida Canadá', x: 5907.87, y: 1015.88, z: -46007.59, metres: 1007, shelterX: 5900.10, shelterZ: -46003.85, heading: 1.034, wide: false },
    { name: 'Jardins 05', street: 'Rua Duque de Caxias', x: 5740.12, y: 1023.44, z: -45988.81, metres: 436, shelterX: 5743.56, shelterZ: -45994.80, heading: -2.090, wide: false },
    { name: 'Jardins 06', street: 'Rua Brigadeiro Jordão', x: 5700.38, y: 995.52, z: -46730.55, metres: 815, shelterX: 5702.76, shelterZ: -46724.07, heading: 1.923, wide: false },
  ] },
  { name: 'Vale', stops: [
    { name: 'Vale 01', street: 'Rua Bazim', x: 6089.60, y: 978.14, z: -47826.13, metres: 438, shelterX: 6088.70, shelterZ: -47832.94, heading: -1.440, wide: false },
    { name: 'Vale 02', street: 'Rua Denise', x: 6351.75, y: 1007.97, z: -47286.69, metres: 1645, shelterX: 6353.00, shelterZ: -47293.50, heading: 4.509, wide: false },
    { name: 'Vale 03', street: 'Rua Denise', x: 6296.21, y: 1008.65, z: -47232.23, metres: 88, shelterX: 6289.22, shelterZ: -47232.91, heading: 6.119, wide: true },
    { name: 'Vale 04', street: 'Rua Cantidio Pereira de Castro', x: 6842.43, y: 1014.66, z: -47486.01, metres: 1593, shelterX: 6846.44, shelterZ: -47480.34, heading: 2.187, wide: false },
    { name: 'Vale 05', x: 6884.50, y: 1006.38, z: -47406.88, metres: 2273, shelterX: 6890.72, shelterZ: -47412.07, heading: -2.447, wide: false },
    { name: 'Vale 06', street: 'Rua Geneve', x: 7029.36, y: 1001.08, z: -47437.32, metres: 1597, shelterX: 7034.15, shelterZ: -47442.26, heading: -2.341, wide: false },
    { name: 'Vale 07', street: 'Rua Antônio Oliveira Damas', x: 6762.15, y: 1000.05, z: -47573.56, metres: 2913, shelterX: 6750.73, shelterZ: -47574.48, heading: 0.893, wide: false },
    { name: 'Vale 08', street: 'Rua Célia', x: 5974.33, y: 977.53, z: -47840.52, metres: 1656, shelterX: 5966.22, shelterZ: -47842.78, heading: -0.271, wide: false },
  ] },
  { name: 'Mirante', stops: [
    { name: 'Mirante 01', street: 'Avenida Vitor Godinho', x: 7399.24, y: 985.48, z: -48456.86, metres: 669, shelterX: 7402.84, shelterZ: -48451.00, heading: 2.121, wide: false },
    { name: 'Mirante 02', street: 'Rua Engenheiro Diogo de Carvalho', x: 8056.67, y: 962.66, z: -48847.67, metres: 872, shelterX: 8058.56, shelterZ: -48840.28, heading: 1.823, wide: true },
    { name: 'Mirante 03', street: 'Rua Doutor José Arthur da Motta Bicudo', x: 7975.73, y: 967.62, z: -48737.58, metres: 264, shelterX: 7970.47, shelterZ: -48732.05, heading: 0.638, wide: false },
    { name: 'Mirante 04', street: 'Rua Doutor Antônio Nicola Padula', x: 8060.14, y: 966.40, z: -48739.29, metres: 108, shelterX: 8066.02, shelterZ: -48735.75, heading: 2.600, wide: true },
    { name: 'Mirante 05', street: 'Rua Embaúbas', x: 8693.81, y: 972.34, z: -49782.76, metres: 1622, shelterX: 8710.49, shelterZ: -49783.36, heading: -3.105, wide: false },
    { name: 'Mirante 06', street: 'Avenida Macedo Soares', x: 7740.68, y: 973.30, z: -48577.98, metres: 2189, shelterX: 7728.39, shelterZ: -48579.57, heading: -1.029, wide: false },
  ] },
  { name: 'Sul', stops: [
    { name: 'Sul 01', x: 7621.76, y: 997.97, z: -48163.15, metres: 2333, shelterX: 7627.42, shelterZ: -48159.27, heading: 2.541, wide: false },
    { name: 'Sul 02', street: 'Rua Jonas Fillipini', x: 8745.13, y: 1033.00, z: -47675.73, metres: 2386, shelterX: 8751.67, shelterZ: -47673.26, heading: 2.894, wide: false },
    { name: 'Sul 03', street: 'Avenida Pedro Paulo', x: 8948.96, y: 965.82, z: -49896.22, metres: 4530, shelterX: 8955.75, shelterZ: -49896.41, heading: -3.113, wide: false },
    { name: 'Sul 04', x: 8338.91, y: 970.29, z: -50118.71, metres: 898, shelterX: 8346.13, shelterZ: -50119.99, heading: -2.966, wide: false },
    { name: 'Sul 05', street: 'Rua Simão C. Saraiva', x: 7737.72, y: 966.52, z: -48717.99, metres: 3473, shelterX: 7743.55, shelterZ: -48721.62, heading: -2.585, wide: false },
    { name: 'Sul 06', street: 'Rua José Cassio de Macedo Soares', x: 7071.06, y: 1060.74, z: -46719.40, metres: 2855, shelterX: 7073.14, shelterZ: -46728.27, heading: -2.353, wide: false },
  ] },
];

export const CAPIVARI_LINE = circuits[0].stops;
export const BUS_STOPS = circuits.flatMap(({ name, stops }, i) => {
  const first = circuits.slice(0, i).reduce((sum, circuit) => sum + circuit.stops.length, 0);
  return stops.map(stop => ({ ...stop, line: name, first, size: stops.length }));
});
export const BUS_RADIUS = 5.5;
export const BUS_DWELL_MS = 3000;
