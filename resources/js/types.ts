export interface Item {
    id: string;
    name: string;
    icon: string;
    color: string;
    space: string;
    parent: string;
    deleted?: number;
    description?: string;
}
export interface Note extends Item {
    body: string;
    extension?: string;
    tags: string[];
    status: string;
    favorite: boolean;
    created: number;
    updated: number;
    opened: number;
    position?: number;
}
export interface Edge {
    id: string;
    from: string;
    to: string;
    type: string;
    description?: string;
}
export interface Workspace {
    spaces: Item[];
    categories: Item[];
    tags: Item[];
    notes: Note[];
    edges: Edge[];
}
export const states = ['Not Started', 'Learning', 'Studied', 'Understood', 'Needs Review'];
export const colors = ['#777b85', '#ce8209', '#3481df', '#0a9986', '#d74b62'];
export const types = [
    'Related to',
    'Part of',
    'Prerequisite',
    'Used in',
    'Example of',
    'Similar to',
    'Depends on',
];
export const nav = {
    Home: 'House',
    'All Notes': 'Files',
    'Graph View': 'Waypoints',
    'Learning Roadmap': 'Route',
    Favorites: 'Star',
    Recent: 'Clock3',
    Tags: 'Tags',
    Trash: 'Trash2',
};
export const uid = () =>
    crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
export const blank = (name = '', icon = 'Folder', color = '#5954e8', space = '', parent = ''): Item => ({
    id: uid(),
    name,
    icon,
    color,
    space,
    parent,
});
export const note = (name: string, space: string, parent = ''): Note => ({
    ...blank(name, 'FileText', '#737783', space, parent),
    body: '',
    tags: [],
    status: states[0],
    favorite: false,
    created: Date.now(),
    updated: Date.now(),
    opened: 0,
});
