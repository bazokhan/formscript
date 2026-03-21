import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { MainLayout } from './layouts/MainLayout';
import { FormList } from './components/form-builder/FormList';
import { FormEditor } from './components/form-builder/FormEditor';
import { FieldTypeList } from './components/form-builder/FieldTypeList';
import { PropList } from './components/form-builder/PropList';
import { FormPreview } from './components/form-builder/FormPreview';
import { Documentation } from './docs/Documentation';
import { LandingPage } from './pages/LandingPage';
import { ExamplesPage } from './pages/ExamplesPage';
import { EmbedRenderersPage } from './pages/EmbedRenderersPage';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<MainLayout />}>
          <Route index element={<LandingPage />} />
          <Route path="forms" element={<FormList />} />
          <Route path="editor" element={<FormEditor />} />
          <Route path="field-types" element={<FieldTypeList />} />
          <Route path="props" element={<PropList />} />
          <Route path="preview" element={<FormPreview />} />
          <Route path="embed/renderers" element={<EmbedRenderersPage />} />
          <Route path="docs" element={<Documentation />} />
          <Route path="examples" element={<ExamplesPage />} />
          <Route path="*" element={<div>Page not found</div>} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
