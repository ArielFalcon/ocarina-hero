// Pages Function for /api/view-time: POST stores the visible time of a batch of views.
import { handlePost } from '../../src/server/view-time';
import type { PopularityContext } from '../../src/server/popularity';

export const onRequestPost = (context: PopularityContext) => handlePost(context);
