import {prepareMarketing} from './marketingPreparation.js';
const n = value => typeof value === 'string' ? value.trim() : '';
export function newPinDraft(product) {
 const {pinterest} = prepareMarketing(product);
 return {product_id:product?.id || '',title:pinterest.title,description:pinterest.description,board_name:'',destination:'website',localTime:''};
}
export function pinPlanPayload(form, now = new Date()) {
 const title=n(form.title), description=n(form.description), board=n(form.board_name);
 if (!form.product_id) throw new Error('Choose a product.');
 if (!title || Array.from(title).length>100) throw new Error('Pin title must have 1–100 characters.');
 if (Array.from(description).length>500) throw new Error('Pin description can have at most 500 characters.');
 if (!board || Array.from(board).length>200) throw new Error('Enter a board name (1–200 characters).');
 if (!['website','gumroad'].includes(form.destination)) throw new Error('Choose a destination.');
 const local = n(form.localTime);
 const d = new Date(local);
 if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) || !Number.isFinite(d.getTime()) || d<=now) throw new Error('Choose a future date and time.');
 const roundTrip = new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
 if (roundTrip!==local) throw new Error('That local time is not available. Choose another.');
 return {product_id:form.product_id,title,description,board_name:board,destination:form.destination,scheduled_at:d.toISOString()};
}
