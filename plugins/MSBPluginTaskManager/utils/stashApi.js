// Everything that talks to the Stash GraphQL API. No DOM code lives here.
(() => {
  const MSB = window.MSBTaskManager;
  const { debugLog } = MSB;

  /** Cache of objects seen in GraphQL responses (filled by fetchInterceptor.js) */

  const stash = {
    galleries: {},
    images: {},
    groups: {},
    performers: {},
    scenes: {},
    studios: {},
  };

  const LIST_QUERIES = {
    findGalleries: "galleries",
    findImages: "images",
    findGroups: "groups",
    findPerformers: "performers",
    findScenes: "scenes",
    findStudios: "studios",
  };

  // Objects nested inside a single-item response; "nested" entries are
  // wrapped, e.g. findScene.groups[].group
  const DETAIL_QUERIES = [
    { findKey: "findScene", key: "groups", nested: true },
    { findKey: "findScene", key: "galleries" },
    { findKey: "findScene", key: "performers" },
    { findKey: "findImage", key: "performers" },
    { findKey: "findGallery", key: "performers" },
    { findKey: "findGallery", key: "scenes" },
  ];

  // Answers differ in the fields they select (this plugin's own queries select
  // few), so an answer adds to what is known about an object, never replaces it
  function remember(key, item) {
    if (item?.id == null) return;
    stash[key][item.id] = { ...stash[key][item.id], ...item };
  }

  function cacheResponse(data) {
    if (!data) return;
    for (const [findKey, key] of Object.entries(LIST_QUERIES)) {
      for (const item of data[findKey]?.[key] ?? []) remember(key, item);
    }
    for (const { findKey, key, nested } of DETAIL_QUERIES) {
      for (const item of data[findKey]?.[key] ?? []) {
        remember(key, nested ? item[key.slice(0, -1)] : item);
      }
    }
  }

  window.stashListener.addEventListener("response", (event) =>
    cacheResponse(event.detail?.data),
  );

  /** Queries */

  const PERFORMER_FILTER = (performerId) => ({
    performers: { modifier: "INCLUDES", value: performerId },
    date: { modifier: "NOT_NULL", value: "" },
  });

  // Each entry: the query and how to build its variables from one parameter
  const QUERIES = {
    performerScenes: {
      query: `query FindScenes($page_filter:FindFilterType $scene_filter:SceneFilterType){findScenes(filter:$page_filter scene_filter:$scene_filter){count scenes{id title date details paths{screenshot} studio{name} performers{id name image_path} tags{id name image_path parents{id name image_path}}}}}`,
      variables: (performerId) => ({
        scene_filter: PERFORMER_FILTER(performerId),
        page_filter: { per_page: 1000 },
      }),
    },
    performerGalleries: {
      query: `query FindGalleries($page_filter:FindFilterType $gallery_filter:GalleryFilterType){findGalleries(filter:$page_filter gallery_filter:$gallery_filter){count galleries{id title date details paths{cover} studio{name} scenes{id} performers{id name image_path} tags{id name image_path parents{id name image_path}}}}}`,
      variables: (performerId) => ({
        gallery_filter: PERFORMER_FILTER(performerId),
        page_filter: { per_page: 1000 },
      }),
    },
    performerByName: {
      query: `query FindPerformers($filter:PerformerFilterType){findPerformers(performer_filter:$filter){count performers{id name gender birthdate urls image_path country custom_fields groups{id name urls}}}}`,
      variables: (name) => ({
        filter: { name: { value: name, modifier: "EQUALS" } },
      }),
    },
    performerByTmdbId: {
      query: `query FindPerformers($filter:PerformerFilterType){findPerformers(performer_filter:$filter){count performers{id name custom_fields}}}`,
      variables: (tmdbId) => ({
        filter: {
          custom_fields: { field: "tmdb_id", modifier: "EQUALS", value: tmdbId },
        },
      }),
    },
    groupsByUrl: {
      query: `query FindGroups($filter:GroupFilterType){findGroups(group_filter:$filter){count groups{id name aliases urls synopsis front_image_path date containing_groups{group{id name}} sub_groups{group{id name}} scene_count scenes{id title date paths{screenshot} tags{name} files{duration} groups{scene_index} performers{id name urls custom_fields}}}}}`,
      variables: (url) => ({
        filter: { url: { value: url, modifier: "INCLUDES" } },
      }),
    },
    scenesByGroup: {
      query: `query FindScenes($filter:FindFilterType){findScenes(filter:$filter){count scenes{id title date paths{screenshot} tags{name} files{duration} performers{id name urls custom_fields} groups{scene_index group{id}}}}}`,
      variables: (q) => ({ filter: { q, sort: "title" } }),
    },
    galleryParentFolder: {
      query: `query FindGallery($id:ID!){findGallery(id:$id){id folder{parent_folder{basename}}}}`,
      variables: (id) => ({ id }),
    },
    imageParentFolder: {
      query: `query FindImage($id:ID!){findImage(id:$id){id visual_files{... on ImageFile{parent_folder{basename}} ... on VideoFile{parent_folder{basename}}}}}`,
      variables: (id) => ({ id }),
    },
    // File and folder names, for the FileToCode dropdown option
    galleryFileName: {
      query: `query FindGallery($id:ID!){findGallery(id:$id){id folder{path} files{basename}}}`,
      variables: (id) => ({ id }),
    },
    sceneFileName: {
      query: `query FindScene($id:ID!){findScene(id:$id){id files{basename}}}`,
      variables: (id) => ({ id }),
    },
    imageFileName: {
      query: `query FindImage($id:ID!){findImage(id:$id){id visual_files{... on ImageFile{basename} ... on VideoFile{basename}}}}`,
      variables: (id) => ({ id }),
    },
    galleryScenes: {
      query: `query FindScenes($filter:SceneFilterType){findScenes(scene_filter:$filter){count scenes{id title date performers{id} studio{id}}}}`,
      variables: (galleryId) => ({
        filter: { galleries: { value: galleryId, modifier: "INCLUDES" } },
      }),
    },
    // A gallery with the details of its linked scenes, for copyLinkedData
    galleryWithScenes: {
      query: `query FindGallery($id:ID!){findGallery(id:$id){id title date performers{id} studio{id} scenes{id title date performers{id} studio{id}}}}`,
      variables: (id) => ({ id }),
    },
    // Galleries under a folder that lack a performer or a studio, for updateFromFolder
    galleriesMissingLinks: {
      query: `query FindGalleries($page_filter:FindFilterType $gallery_filter:GalleryFilterType){findGalleries(filter:$page_filter gallery_filter:$gallery_filter){count galleries{id title code date studio{id} performers{id} folder{path} files{path}}}}`,
      variables: (folderName) => ({
        gallery_filter: {
          path: { value: folderName, modifier: "INCLUDES" },
          AND: {
            performer_count: { modifier: "EQUALS", value: 0 },
            OR: { studios: { modifier: "IS_NULL" } },
          },
        },
        page_filter: { per_page: -1 },
      }),
    },
    studioByName: {
      query: `query FindStudios($filter:StudioFilterType){findStudios(studio_filter:$filter){count studios{id name}}}`,
      variables: (name) => ({
        filter: { name: { value: name, modifier: "EQUALS" } },
      }),
    },
    performerVisitInfo: {
      query: `query FindPerformer($id:ID!){findPerformer(id:$id){id updated_at custom_fields urls stash_ids{stash_id endpoint}}}`,
      variables: (id) => ({ id }),
    },
    // Every gallery of the performer that carries the portfolio tag (all of them,
    // not Stash's first page; other performers or tags on a gallery do not exclude it)
    portfolioGalleries: {
      query: `query FindGalleries($page_filter:FindFilterType $gallery_filter:GalleryFilterType){findGalleries(filter:$page_filter gallery_filter:$gallery_filter){count galleries{id title image_count}}}`,
      variables: ({ performerId, tagId }) => ({
        gallery_filter: {
          performers: { modifier: "INCLUDES", value: performerId },
          tags: { modifier: "INCLUDES", value: tagId },
        },
        page_filter: { per_page: -1 },
      }),
    },
    unorganizedImageCount: {
      query: `query FindImages($image_filter:ImageFilterType){findImages(image_filter:$image_filter){count}}`,
      variables: (galleryIds) => ({
        image_filter: {
          organized: false,
          galleries: { modifier: "INCLUDES", value: galleryIds },
        },
      }),
    },
  };

  const MUTATIONS = {
    performerCreate: `mutation PerformerCreate($input:PerformerCreateInput!){performerCreate(input:$input){id}}`,
    performerUpdate: `mutation PerformerUpdate($input:PerformerUpdateInput!){performerUpdate(input:$input){id}}`,
    studioCreate: `mutation StudioCreate($input:StudioCreateInput!){studioCreate(input:$input){id}}`,
    groupCreate: `mutation GroupCreate($input:GroupCreateInput!){groupCreate(input:$input){id}}`,
    groupUpdate: `mutation GroupUpdate($input:GroupUpdateInput!){groupUpdate(input:$input){id}}`,
    sceneUpdate: `mutation SceneUpdate($input:SceneUpdateInput!){sceneUpdate(input:$input){id performers{id}}}`,
    galleryUpdate: `mutation GalleryUpdate($input:GalleryUpdateInput!){galleryUpdate(input:$input){id}}`,
    galleriesUpdate: `mutation GalleriesUpdate($input:[GalleryUpdateInput!]!){galleriesUpdate(input:$input){id}}`,
    imageUpdate: `mutation ImageUpdate($input:ImageUpdateInput!){imageUpdate(input:$input){id}}`,
    bulkSceneUpdate: `mutation BulkSceneUpdate($input:BulkSceneUpdateInput!){bulkSceneUpdate(input:$input){id}}`,
    execSQL: `mutation ExecSQL($sql:String!,$args:[Any]){execSQL(sql:$sql,args:$args){rows_affected}}`,
  };

  /** Run a named query from QUERIES; returns the response `data` object */
  async function queryStash(name, parameter) {
    const { query, variables } = QUERIES[name];
    const result = await csLib.callGQL({ query, variables: variables(parameter) });
    debugLog(`queryStash:${name}`, result);
    return result;
  }

  /**
   * Run a named mutation from MUTATIONS with the given input; returns the
   * response `data` object. Throws when Stash refuses it: csLib.callGQL drops the
   * `errors` of an answer, which would make a refused change look like a saved one.
   */
  async function updateStash(name, input) {
    const query = MUTATIONS[name];
    if (!query) throw new Error(`Unknown mutation: ${name}`);
    // execSQL takes its variables directly; every other mutation wraps them in `input`
    const variables = name === "execSQL" ? input : { input };
    const response = await fetch(`${MSB.BASE_URL}graphql`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
    });
    const answer = await response.json();
    debugLog(`updateStash:${name}`, answer);
    if (answer?.errors?.length || !answer?.data) {
      const reason =
        answer?.errors?.map((error) => error.message).join("; ") ||
        "no answer from Stash";
      throw new Error(`${name}: ${reason}`);
    }
    return answer.data;
  }

  Object.assign(MSB, { stash, MUTATIONS, queryStash, updateStash });
})();
