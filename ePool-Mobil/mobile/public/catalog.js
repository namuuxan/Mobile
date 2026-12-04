export const rooms = {
  standard: { name: 'Энгийн өрөө', capacity: '1–4 хүн', image: '/assets/standard.jpg', prices: {1:20000, 2:35000, 4:60000} },
  vip: { name: 'VIP өрөө', capacity: '4–6 хүн', image: '/assets/vip.webp', prices: {1:40000, 2:70000, 4:120000} }
};
export const money = value => new Intl.NumberFormat('en-US').format(value) + '₮';
export const localDate = () => new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Ulaanbaatar'}).format();
