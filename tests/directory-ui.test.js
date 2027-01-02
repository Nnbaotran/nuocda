import assert from 'node:assert/strict';
import {test} from 'node:test';
import {directoryPageTarget,nameInitials} from '../src/lib/directory-ui.js';
test('directory pagination is bounded and initials support Vietnamese names',()=>{
 assert.equal(directoryPageTarget({dataset:{dirPage:'1'}},{page:3,pages:3}),3);
 assert.equal(directoryPageTarget({dataset:{dirPageTo:'first'}},{page:3,pages:3}),1);
 assert.equal(directoryPageTarget({dataset:{dirPageTo:'last'}},{page:1,pages:3}),3);
 assert.equal(nameInitials(' Đỗ Quang Trung '),'ĐQ');
});
