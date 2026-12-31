export const EXAMPLE_TITLE='Commerce checkout';
export const EXAMPLE_BRIEF=`Build an online store for small businesses.\n\nR1: Users must browse products.\nR2: Users must add products to the cart after R1.\nR3: Users must checkout after R2.\nR4: Login must be mandatory for purchases.\nR5: Users can purchase products without logging in.\nR6: Payments should be secure.\nR7: Search must be fast.\nR8: Users must view their order history after R3.`;
export const pretty=(value:string)=>value.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
export const dateLabel=(value:string)=>new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(new Date(value));
