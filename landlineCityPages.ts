export interface LandlineCityPage {
  slug: string;
  name: string;
  areaCode: string;
  province: string;
}

export const landlineCityPages: LandlineCityPage[] = [
  { slug: 'bloemfontein', name: 'Bloemfontein', areaCode: '051', province: 'Free State' },
  { slug: 'cape-town', name: 'Cape Town', areaCode: '021', province: 'Western Cape' },
  { slug: 'durban', name: 'Durban', areaCode: '031', province: 'KwaZulu-Natal' },
  { slug: 'east-london', name: 'East London', areaCode: '043', province: 'Eastern Cape' },
  { slug: 'george', name: 'George', areaCode: '044', province: 'Western Cape' },
  { slug: 'gqeberha', name: 'Gqeberha', areaCode: '041', province: 'Eastern Cape' },
  { slug: 'johannesburg', name: 'Johannesburg', areaCode: '010 and 011', province: 'Gauteng' },
  { slug: 'nelspruit', name: 'Nelspruit', areaCode: '013', province: 'Mpumalanga' },
  { slug: 'polokwane', name: 'Polokwane', areaCode: '015', province: 'Limpopo' },
  { slug: 'pretoria', name: 'Pretoria', areaCode: '012', province: 'Gauteng' },
];
